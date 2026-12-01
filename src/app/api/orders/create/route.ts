import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { generateUniqueOrderNumber } from "@/lib/orderNumber";
import {
  findCountryByCode,
  findCountryByDialCode,
  validatePhoneForCountry,
} from "@/lib/countryCodes";
import { getUserSession, createUserSession } from "@/lib/userAuth";
import { sendTelegramOrderAlert } from "@/lib/telegram";
import { sanitizeString } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";
import { extractConfigurations } from "@/lib/configurations";
import { syncOrderToGoogleSheets } from "@/lib/googleSheets";
import { verifyPaymentReceiptWithGemini } from "@/lib/geminiReceiptVerifier";

interface IdempotencyEntry {
  status: "IN_FLIGHT" | "DONE";
  createdAt: number;
  responsePayload?: Record<string, unknown>;
}

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const MAX_IDEMPOTENCY_KEYS = 2_000;
const globalForOrderIdempotency = globalThis as unknown as {
  premikeysOrderIdempotency?: Map<string, IdempotencyEntry>;
};
const orderIdempotencyMap =
  globalForOrderIdempotency.premikeysOrderIdempotency ?? new Map<string, IdempotencyEntry>();
if (!globalForOrderIdempotency.premikeysOrderIdempotency) {
  globalForOrderIdempotency.premikeysOrderIdempotency = orderIdempotencyMap;
}

function pruneIdempotencyMap(now: number) {
  for (const [k, v] of orderIdempotencyMap.entries()) {
    if (now - v.createdAt > IDEMPOTENCY_TTL_MS) {
      orderIdempotencyMap.delete(k);
    }
  }
  if (orderIdempotencyMap.size >= MAX_IDEMPOTENCY_KEYS) {
    let evicted = 0;
    for (const k of orderIdempotencyMap.keys()) {
      orderIdempotencyMap.delete(k);
      evicted++;
      if (evicted >= 50) break;
    }
  }
}

export async function POST(req: Request) {
  let activeIdempotencyKey: string | null = null;
  let idempotencyMarkedDone = false;

  try {
    const ip = getClientIp(req);
    const rateCheck = checkRateLimit(`order_create_${ip}`, 15, 10 * 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many order creation requests. Please wait ${rateCheck.retryAfterSec} seconds before trying again.` },
        { status: 429 }
      );
    }

    const rawIdemKey = req.headers.get("idempotency-key")?.trim();
    if (rawIdemKey && /^[a-zA-Z0-9_-]{8,128}$/.test(rawIdemKey)) {
      const now = Date.now();
      pruneIdempotencyMap(now);
      const scopedKey = `${ip}:${rawIdemKey}`;
      const existingEntry = orderIdempotencyMap.get(scopedKey);
      if (existingEntry && now - existingEntry.createdAt <= IDEMPOTENCY_TTL_MS) {
        if (existingEntry.status === "IN_FLIGHT") {
          return NextResponse.json(
            { error: "Order submission is already in progress. Please wait." },
            { status: 409 }
          );
        }
        if (existingEntry.status === "DONE" && existingEntry.responsePayload) {
          return NextResponse.json(existingEntry.responsePayload);
        }
      }
      orderIdempotencyMap.set(scopedKey, { status: "IN_FLIGHT", createdAt: now });
      activeIdempotencyKey = scopedKey;
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid order request payload." }, { status: 400 });
    }

    const {
      customerName,
      customerPhone,
      countryDialCode,
      countryCode,
      customerEmail,
      paymentMethodId,
      paymentReference,
      paymentScreenshotUrl,
      promoCode,
      customerNotes,
      items,
      autoSignup,
      password,
    } = body;

    const cleanCustomerName = sanitizeString(customerName, 80);
    const cleanCustomerEmail = sanitizeString(customerEmail, 100).toLowerCase();
    const cleanCustomerNotes = customerNotes ? sanitizeString(customerNotes, 500) : null;
    let cleanPaymentRef = paymentReference ? sanitizeString(paymentReference, 100) : null;

    // 1. Validate Customer Information
    if (!cleanCustomerName || cleanCustomerName.length < 2) {
      return NextResponse.json({ error: "Please enter your full name." }, { status: 400 });
    }

    const targetCountry = countryCode
      ? findCountryByCode(countryCode)
      : findCountryByDialCode(countryDialCode || "+20");

    const phoneValidation = validatePhoneForCountry(targetCountry, customerPhone);
    if (!phoneValidation.isValid) {
      return NextResponse.json({ error: phoneValidation.error || "Please enter a valid phone number." }, { status: 400 });
    }

      if (!cleanCustomerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanCustomerEmail)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }

      const normalizedPhone = phoneValidation.fullInternationalNumber;

      // 2. Validate Items
      if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ error: "Your shopping cart is empty." }, { status: 400 });
      }
      if (items.length > 50) {
        return NextResponse.json({ error: "Too many items in a single order." }, { status: 400 });
      }

      // 3. Validate Payment Method
        if (!paymentMethodId || typeof paymentMethodId !== "string") {
          return NextResponse.json({ error: "Please select a payment method." }, { status: 400 });
        }

        const paymentMethod = await prisma.paymentMethod.findUnique({
          where: { id: paymentMethodId },
        });

        if (!paymentMethod || !paymentMethod.isActive) {
          return NextResponse.json({ error: "The selected payment method is unavailable." }, { status: 400 });
        }

        if (paymentMethod.requireScreenshot && !paymentScreenshotUrl) {
          return NextResponse.json(
            { error: `Payment receipt screenshot is required for ${paymentMethod.name}. Please upload your transfer confirmation.` },
            { status: 400 }
          );
        }

        const isDevMockReceipt =
          process.env.NODE_ENV !== "production" &&
          typeof paymentScreenshotUrl === "string" &&
          paymentScreenshotUrl.includes("proof_mock_");

        if (paymentScreenshotUrl) {
          if (
            typeof paymentScreenshotUrl !== "string" ||
            !/^\/api\/admin\/screenshots\/proof_[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|gif)$/i.test(paymentScreenshotUrl)
          ) {
            return NextResponse.json({ error: "Invalid payment screenshot URL format." }, { status: 400 });
          }

          if (paymentMethod.requireScreenshot && !isDevMockReceipt) {
            const screenshotFilename = path.basename(paymentScreenshotUrl.split("?")[0]);
            const uploadedExistsInDb = await prisma.uploadedFile.findUnique({
              where: { filename: screenshotFilename },
              select: { id: true, category: true },
            });
            let existsOnDisk = false;
            if (!uploadedExistsInDb && process.env.NODE_ENV !== "production") {
              try {
                existsOnDisk = fs.existsSync(
                  path.join(process.cwd(), "storage", "screenshots", screenshotFilename)
                );
              } catch {
                existsOnDisk = false;
              }
            }
            if ((!uploadedExistsInDb || uploadedExistsInDb.category !== "screenshot") && !existsOnDisk) {
              return NextResponse.json(
                { error: "Uploaded payment screenshot could not be found. Please re-upload your transfer confirmation." },
                { status: 400 }
              );
            }
          }

          // Prevent reusing a previously uploaded receipt screenshot across multiple orders
            if (!isDevMockReceipt) {
              const duplicateReceiptOrder = await prisma.order.findFirst({
                where: { paymentScreenshotUrl },
                select: { id: true },
              });
              if (duplicateReceiptOrder) {
                return NextResponse.json(
                  { error: "This payment screenshot has already been used for another order. Please upload a fresh receipt." },
                  { status: 400 }
                );
              }
            }
          }

          // 4. Fetch Products from DB (deduplicating productIds so multi-configuration carts work!) & Recompute Totals on Server
          const rawProductIds: string[] = [];
          for (const item of items) {
            if (!item || typeof item.productId !== "string" || !item.productId.trim()) {
              return NextResponse.json({ error: "Invalid product identifier in cart." }, { status: 400 });
            }
            rawProductIds.push(item.productId.trim());
          }
          const uniqueProductIds = Array.from(new Set(rawProductIds));

          const dbProducts = await prisma.product.findMany({
            where: {
              id: { in: uniqueProductIds },
              isPublished: true,
              isArchived: false,
            },
            include: {
              images: { orderBy: { displayOrder: "asc" }, take: 1 },
              attributeValues: true,
            },
          });

            if (dbProducts.length !== uniqueProductIds.length) {
              return NextResponse.json(
                { error: "One or more products in your cart are no longer available. Please review your cart." },
                { status: 400 }
              );
            }

            const dbProductMap = new Map(dbProducts.map((p) => [p.id, p]));

            let serverSubtotal = 0;
            const aggregatedProductQuantities = new Map<string, { title: string; totalQty: number; maxStock: number }>();
            const orderItemsSnapshot: {
              productId: string;
              categoryId: string;
              productTitle: string;
              productSlug: string;
              productImage: string | null;
              quantity: number;
              originalPrice: number;
              salePrice: number;
              discountPercent: number;
              lineTotal: number;
            }[] = [];

            for (const item of items) {
              const dbProd = dbProductMap.get(item.productId.trim());
              if (!dbProd) {
                return NextResponse.json({ error: `Product not found: ${item.productId}` }, { status: 400 });
              }

              if (dbProd.availability === "OUT_OF_STOCK" || (typeof dbProd.stockQuantity === "number" && dbProd.stockQuantity <= 0)) {
                return NextResponse.json({ error: `"${dbProd.title}" is currently out of stock.` }, { status: 400 });
              }

              const qty = Math.max(1, Math.min(50, parseInt(item.quantity, 10) || 1));

              // Check for matching configuration
              const prodConfigs = extractConfigurations(dbProd);
              let matchedConfig = null;
                if (prodConfigs.length > 0) {
                  if (typeof item.configurationId === "string" && item.configurationId.trim()) {
                    matchedConfig = prodConfigs.find((c) => c.id === item.configurationId.trim()) || null;
                  }
                  if (!matchedConfig && typeof item.configurationName === "string" && item.configurationName.trim()) {
                    matchedConfig =
                      prodConfigs.find((c) => c.name.toLowerCase() === item.configurationName.trim().toLowerCase()) || null;
                  }
                  if (!matchedConfig) {
                    return NextResponse.json(
                      { error: `Please select a valid edition/configuration for "${dbProd.title}".` },
                      { status: 400 }
                    );
                  }
                  if (matchedConfig.isAvailable === false || (typeof matchedConfig.stockQuantity === "number" && matchedConfig.stockQuantity <= 0)) {
                    return NextResponse.json(
                      { error: `"${dbProd.title} (${matchedConfig.name})" is currently out of stock.` },
                      { status: 400 }
                    );
                  }
                  if (typeof matchedConfig.stockQuantity === "number" && qty > matchedConfig.stockQuantity) {
                    return NextResponse.json(
                      { error: `Only ${matchedConfig.stockQuantity} unit(s) of "${dbProd.title} (${matchedConfig.name})" are currently available.` },
                      { status: 400 }
                    );
                  }
                }

                  const prevAgg = aggregatedProductQuantities.get(dbProd.id);
                  const newTotalQty = (prevAgg?.totalQty || 0) + qty;
                  if (typeof dbProd.stockQuantity === "number" && newTotalQty > dbProd.stockQuantity) {
                    return NextResponse.json(
                      { error: `Only ${dbProd.stockQuantity} unit(s) of "${dbProd.title}" are currently available.` },
                      { status: 400 }
                    );
                  }
                  aggregatedProductQuantities.set(dbProd.id, {
                    title: dbProd.title,
                    totalQty: newTotalQty,
                    maxStock: dbProd.stockQuantity,
                  });

                  const effectiveSalePrice = matchedConfig ? matchedConfig.salePrice : dbProd.salePrice;
                  const effectiveOriginalPrice = matchedConfig ? matchedConfig.originalPrice : dbProd.originalPrice;
                  const effectiveDiscount = matchedConfig ? matchedConfig.discountPercent : dbProd.discountPercent;
                  const effectiveTitle = matchedConfig ? `${dbProd.title} (${matchedConfig.name})` : dbProd.title;

                  const lineTotal = effectiveSalePrice * qty;
                  serverSubtotal += lineTotal;

                  const primaryImg = dbProd.images[0]?.url || null;

                  orderItemsSnapshot.push({
                    productId: dbProd.id,
                    categoryId: dbProd.categoryId,
                    productTitle: effectiveTitle,
                    productSlug: dbProd.slug,
                    productImage: primaryImg,
                    quantity: qty,
                    originalPrice: effectiveOriginalPrice,
                    salePrice: effectiveSalePrice,
                    discountPercent: effectiveDiscount,
                    lineTotal,
                  });
                }

                // 5. Server-side Promo Code Revalidation & Calculation
                let promoDiscountAmount = 0;
                let appliedPromoRecord: {
                  id: string;
                  code: string;
                  startDate: Date | null;
                  endDate: Date | null;
                  maxUses: number | null;
                  maxUsesPerCustomer: number | null;
                } | null = null;

                if (promoCode && typeof promoCode === "string" && promoCode.trim()) {
                  const codeClean = promoCode.trim().toUpperCase();
                  const promo = await prisma.promoCode.findUnique({
                    where: { code: codeClean },
                  });

                  if (promo && promo.isActive) {
                    const now = new Date();
                    const validDates = (!promo.startDate || promo.startDate <= now) && (!promo.endDate || promo.endDate >= now);
                    const validUses = !promo.maxUses || promo.currentUses < promo.maxUses;
                    const validSubtotal = !promo.minSubtotal || serverSubtotal >= promo.minSubtotal;

                    let validPerCustomer = true;
                    if (promo.maxUsesPerCustomer && promo.maxUsesPerCustomer > 0) {
                      const customerUses = await prisma.promoCodeUsage.count({
                        where: {
                          promoCodeId: promo.id,
                          OR: [
                            { customerPhone: normalizedPhone },
                            { customerEmail: cleanCustomerEmail },
                          ],
                        },
                      });
                      if (customerUses >= promo.maxUsesPerCustomer) {
                        validPerCustomer = false;
                      }
                    }

                    if (validDates && validUses && validSubtotal && validPerCustomer) {
                      let qualifyingSubtotal = 0;
                      let eligiblePIds: string[] = [];
                      let eligibleCatIds: string[] = [];
                      try {
                        if (promo.eligibleProductIds) eligiblePIds = JSON.parse(promo.eligibleProductIds);
                    } catch { }
                    try {
                      if (promo.eligibleCategoryIds) eligibleCatIds = JSON.parse(promo.eligibleCategoryIds);
                    } catch { }

                    for (const itemSnap of orderItemsSnapshot) {
                      if (promo.minProductPrice && itemSnap.salePrice < promo.minProductPrice) {
                        continue;
                      }
                      if (eligiblePIds.length > 0 && !eligiblePIds.includes(itemSnap.productId)) {
                        continue;
                      }
                      if (eligibleCatIds.length > 0 && !eligibleCatIds.includes(itemSnap.categoryId)) {
                        continue;
                      }
                      qualifyingSubtotal += itemSnap.salePrice * itemSnap.quantity;
                    }

                    if (qualifyingSubtotal > 0) {
                      if (promo.discountType === "PERCENTAGE") {
                        promoDiscountAmount = Math.round((qualifyingSubtotal * promo.discountValue) / 100);
                        if (promo.maxDiscountAmount && promoDiscountAmount > promo.maxDiscountAmount) {
                          promoDiscountAmount = promo.maxDiscountAmount;
                        }
                      } else {
                        promoDiscountAmount = Math.min(promo.discountValue, qualifyingSubtotal);
                      }
                      promoDiscountAmount = Math.min(promoDiscountAmount, serverSubtotal);
                      appliedPromoRecord = promo;
                    }
                  }
                }
              }

              const finalTotal = Math.max(0, serverSubtotal - promoDiscountAmount);

              // 5.5 Validate Payment Method Min/Max Amount Constraints
              if (typeof paymentMethod.minAmount === "number" && paymentMethod.minAmount > 0 && finalTotal < paymentMethod.minAmount) {
                return NextResponse.json(
                  { error: `Minimum order total for ${paymentMethod.name} is ${paymentMethod.minAmount} ${paymentMethod.currency || "EGP"}.` },
                  { status: 400 }
                );
              }
              if (typeof paymentMethod.maxAmount === "number" && paymentMethod.maxAmount > 0 && finalTotal > paymentMethod.maxAmount) {
                return NextResponse.json(
                  { error: `Maximum order total for ${paymentMethod.name} is ${paymentMethod.maxAmount} ${paymentMethod.currency || "EGP"}.` },
                  { status: 400 }
                );
              }

              // 6. Automated Payment Proof Verification (run BEFORE creating any account/session or DB transaction)
              let isAiVerified = false;
              let aiVerificationNote = "";
              let aiDetectedAmount: number | null = null;
              let aiDetectedReceiver: string | null = null;
              let initialPaymentStatus = "AWAITING_VERIFICATION";

              if (paymentMethod.requireScreenshot && paymentScreenshotUrl) {
                const customerVisibleNotes = [
                  paymentMethod.instructions,
                  paymentMethod.description,
                  paymentMethod.accountDetails ? `Account / Phone / Wallet: ${paymentMethod.accountDetails}` : null,
                  paymentMethod.recipientName ? `Recipient Name: ${paymentMethod.recipientName}` : null,
                ]
                  .filter(Boolean)
                  .join("\n");

                const verification = await verifyPaymentReceiptWithGemini({
                  screenshotUrl: paymentScreenshotUrl,
                  expectedAmount: finalTotal,
                  currency: paymentMethod.currency || "EGP",
                  expectedRecipientName: paymentMethod.recipientName,
                  expectedAccountDetails: paymentMethod.accountDetails,
                  customerVisibleNotes,
                  paymentMethodName: paymentMethod.name,
                });

                if (!verification.isValid) {
                  return NextResponse.json(
                    {
                      error: `Payment Proof Verification Declined: ${verification.rejectionReason || "The uploaded screenshot does not match the required payment details."
                        }`,
                    },
                    { status: 400 }
                  );
                }

                if (verification.status === "VERIFIED") {
                  isAiVerified = true;
                  initialPaymentStatus = "VERIFIED";
                  aiDetectedAmount = verification.detectedAmount || finalTotal;
                  aiDetectedReceiver = verification.detectedReceiver || paymentMethod.recipientName || null;
                  aiVerificationNote = ` [AI Verified: Matched ${aiDetectedAmount} ${paymentMethod.currency || "EGP"}]`;

                  if (!cleanPaymentRef && verification.transactionReference) {
                    cleanPaymentRef = sanitizeString(verification.transactionReference, 100) || null;
                  }
                } else if (verification.status === "SKIPPED" && verification.note) {
                  aiVerificationNote = ` [${verification.note}]`;
                }
              }

                  // 6.5 Generate Unique Order Number (#DN...) & Resolve/Signup User Session (only after payment check passes)
                  const orderNumber = await generateUniqueOrderNumber();

                  let orderUserId: string | null = null;
                  const activeSessionUser = await getUserSession();
                  if (activeSessionUser) {
                    orderUserId = activeSessionUser.id;
                  } else if (autoSignup && password && typeof password === "string" && password.length >= 8 && password.length <= 128) {
                    try {
                      let user = await prisma.user.findFirst({
                        where: {
                          OR: [{ email: cleanCustomerEmail }, { phone: normalizedPhone }],
                        },
                      });

                      if (user) {
                        if (user.passwordHash) {
                          const isMatch = await bcrypt.compare(password, user.passwordHash);
                          if (isMatch) {
                            orderUserId = user.id;
                            await createUserSession(user.id, req.headers);
                          }
                        }
                      } else {
                        const passwordHash = await bcrypt.hash(password, 12);
                        user = await prisma.user.create({
                          data: {
                            name: cleanCustomerName,
                            email: cleanCustomerEmail,
                            phone: normalizedPhone,
                            passwordHash,
                          },
                        });
                        orderUserId = user.id;
                        await createUserSession(user.id, req.headers);
                      }
                    } catch (authErr) {
                      console.warn("Auto-signup note:", authErr);
                    }
                  }

                  // 7. Atomic Database Transaction (prevents race conditions on stock, promo codes, payment ref, and receipt replay)
                  const newOrder = await prisma.$transaction(async (tx) => {
                    // 7a. Re-verify duplicate screenshot & paymentReference inside transaction
                    if (paymentScreenshotUrl && !isDevMockReceipt) {
                      const dupInTx = await tx.order.findFirst({
                        where: { paymentScreenshotUrl },
                        select: { id: true },
                      });
                      if (dupInTx) {
                        throw new Error("BUSINESS_ERROR:This payment screenshot has already been used for another order. Please upload a fresh receipt.");
                      }
                    }

                      if (cleanPaymentRef && cleanPaymentRef.length >= 6 && !isDevMockReceipt) {
                        const dupRef = await tx.order.findFirst({
                          where: {
                            paymentReference: cleanPaymentRef,
                            status: { not: "REJECTED" },
                          },
                          select: { id: true },
                        });
                        if (dupRef) {
                          throw new Error("BUSINESS_ERROR:This payment transaction reference has already been used for another order.");
                        }
                      }

                      // 7b. Decrement aggregated product stock quantities atomically and verify availability
                      for (const [productId, agg] of aggregatedProductQuantities.entries()) {
                        const stockUpdate = await tx.product.updateMany({
                          where: {
                            id: productId,
                            isPublished: true,
                            isArchived: false,
                            NOT: { availability: "OUT_OF_STOCK" },
                            stockQuantity: { gte: agg.totalQty },
                          },
                          data: {
                            stockQuantity: { decrement: agg.totalQty },
                          },
                        });

                        if (stockUpdate.count === 0) {
                          throw new Error(
                              `BUSINESS_ERROR:Insufficient stock for "${agg.title}". Another customer may have just purchased the last available unit.`
                          );
                        }
                      }

                      // 7c. Atomically validate and increment promo code usage inside transaction
                      const effectivePromoRecord = appliedPromoRecord;
                      const effectiveDiscountAmount = promoDiscountAmount;

                      if (effectivePromoRecord) {
                        const txNow = new Date();
                        if (
                          (effectivePromoRecord.startDate && effectivePromoRecord.startDate > txNow) ||
                          (effectivePromoRecord.endDate && effectivePromoRecord.endDate < txNow)
                        ) {
                          throw new Error(
                            "BUSINESS_ERROR:This promo code has expired. Please review your order total and try again."
                          );
                        }

                        if (effectivePromoRecord.maxUsesPerCustomer && effectivePromoRecord.maxUsesPerCustomer > 0) {
                          const customerUsesInTx = await tx.promoCodeUsage.count({
                            where: {
                              promoCodeId: effectivePromoRecord.id,
                              OR: [
                                { customerPhone: normalizedPhone },
                                { customerEmail: cleanCustomerEmail },
                              ],
                            },
                          });
                          if (customerUsesInTx >= effectivePromoRecord.maxUsesPerCustomer) {
                            throw new Error(
                              "BUSINESS_ERROR:This promo code has reached its per-customer usage limit. Please review your order total and try again."
                            );
                          }
                        }

                          const promoWhere: {
                            id: string;
                            isActive: boolean;
                            currentUses?: { lt: number };
                          } = {
                            id: effectivePromoRecord.id,
                            isActive: true,
                          };
                          if (effectivePromoRecord.maxUses && effectivePromoRecord.maxUses > 0) {
                            promoWhere.currentUses = { lt: effectivePromoRecord.maxUses };
                          }

                          const promoUpdate = await tx.promoCode.updateMany({
                            where: promoWhere,
                            data: { currentUses: { increment: 1 } },
                          });

                          if (promoUpdate.count === 0) {
                            throw new Error(
                              "BUSINESS_ERROR:This promo code is no longer available or has reached its usage limit. Please review your order total and try again."
                            );
                          }
                        }

                        const effectiveFinalTotal = Math.max(0, serverSubtotal - effectiveDiscountAmount);

                        // 7d. Create order record
                        const order = await tx.order.create({
                          data: {
                            orderNumber,
                            userId: orderUserId,
                            customerName: cleanCustomerName,
                            customerPhone: normalizedPhone,
                            countryCode: targetCountry.code,
                            customerEmail: cleanCustomerEmail,
                            status: "PENDING",
                            paymentStatus: initialPaymentStatus,
                            paymentMethodId: paymentMethod.id,
                            paymentMethodName: paymentMethod.name,
                            paymentReference: cleanPaymentRef,
                            paymentScreenshotUrl: paymentScreenshotUrl || null,
                            subtotal: serverSubtotal,
                            discountAmount: effectiveDiscountAmount,
                            promoCodeId: effectivePromoRecord?.id || null,
                            promoCodeCode: effectivePromoRecord?.code || null,
                            totalAmount: effectiveFinalTotal,
                            currency: paymentMethod.currency || "EGP",
                            customerNotes: cleanCustomerNotes,
                            items: {
                              create: orderItemsSnapshot.map((item) => ({
                                productId: item.productId,
                                productTitle: item.productTitle,
                                productSlug: item.productSlug,
                                productImage: item.productImage,
                                quantity: item.quantity,
                                originalPrice: item.originalPrice,
                                salePrice: item.salePrice,
                                discountPercent: item.discountPercent,
                                lineTotal: item.lineTotal,
                              })),
                            },
                            statusHistory: {
                              create: {
                                fromStatus: "NONE",
                                toStatus: "PENDING",
                                changedBy: "CUSTOMER",
                                notes: `Order created online. Payment method: ${paymentMethod.name}.${aiVerificationNote || " Awaiting manual verification."}`,
                              },
                            },
                          },
                          include: {
                            items: true,
                          },
                        });

                        // 7e. Record promo code usage linked to the created order
                        if (effectivePromoRecord) {
                          await tx.promoCodeUsage.create({
                            data: {
                              promoCodeId: effectivePromoRecord.id,
                              orderId: order.id,
                              customerPhone: normalizedPhone,
                              customerEmail: cleanCustomerEmail,
                              discountAmount: effectiveDiscountAmount,
                            },
                          });
                        }

                            return order;
                          });

                          // Clear saved cart AFTER transaction commits (outside tx so it cannot abort PostgreSQL tx)
                          if (orderUserId) {
                            await prisma.user
                              .update({
                                where: { id: orderUserId },
                                data: { cartData: null, cartUpdatedAt: new Date() },
                        })
                    .catch(() => { });
                }

              // Dispatch Telegram notification with payment screenshot & interactive action buttons
              try {
                await sendTelegramOrderAlert({
                  id: newOrder.id,
                  orderNumber: newOrder.orderNumber,
                  totalAmount: newOrder.totalAmount,
                  subtotal: newOrder.subtotal,
                  discountAmount: newOrder.discountAmount,
                  promoCodeCode: newOrder.promoCodeCode,
                  currency: newOrder.currency,
                  paymentMethodName: newOrder.paymentMethodName,
                  paymentReference: newOrder.paymentReference,
                  paymentScreenshotUrl: newOrder.paymentScreenshotUrl,
                  customerName: newOrder.customerName,
                  customerPhone: newOrder.customerPhone,
                  customerEmail: newOrder.customerEmail,
                  customerNotes: newOrder.customerNotes,
                  aiVerified: isAiVerified,
                  detectedAmount: aiDetectedAmount,
                  detectedReceiver: aiDetectedReceiver,
                    items: newOrder.items.map((i) => ({
                      productTitle: i.productTitle,
                      quantity: i.quantity,
                      lineTotal: i.lineTotal,
                    })),
                  });
                } catch (telegramErr) {
                  console.error("Telegram notification error:", telegramErr);
                }

                // Sync order to Google Sheets if configured
                try {
                  await syncOrderToGoogleSheets(newOrder);
                } catch (sheetErr) {
                  console.warn("Google Sheets order sync note:", sheetErr);
                }

                  const responsePayload = {
                    success: true,
                    orderNumber: newOrder.orderNumber,
                    totalAmount: newOrder.totalAmount,
                    currency: newOrder.currency,
                    paymentMethodName: newOrder.paymentMethodName,
                };

                if (activeIdempotencyKey) {
                  orderIdempotencyMap.set(activeIdempotencyKey, {
                    status: "DONE",
                    createdAt: Date.now(),
                    responsePayload,
                  });
                  idempotencyMarkedDone = true;
                }

                return NextResponse.json(responsePayload);
              } catch (error: unknown) {
                const errMsg = (error as { message?: string })?.message || "";
                if (typeof errMsg === "string" && errMsg.startsWith("BUSINESS_ERROR:")) {
                  return NextResponse.json(
                    { error: errMsg.replace("BUSINESS_ERROR:", "") },
                    { status: 400 }
                  );
                }
                console.error("Order creation failed:", error);
                return NextResponse.json({ error: "Failed to create order. Please try again." }, { status: 500 });
              } finally {
                if (activeIdempotencyKey && !idempotencyMarkedDone) {
                  orderIdempotencyMap.delete(activeIdempotencyKey);
                }
              }
            }
