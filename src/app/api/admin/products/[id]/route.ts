import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { extractConfigurations } from "@/lib/configurations";
import { isValidId, sanitizeString, sanitizeText, sanitizeSafeUrl } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("products");
    if (!auth.authorized) return auth.response;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
    }
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        attributeValues: true,
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      product: {
        ...product,
        configurations: extractConfigurations(product),
      },
    });
  } catch (error) {
    console.error("Failed to load product:", error);
    return NextResponse.json({ error: "Failed to load product." }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("products");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
    }
    const body = await req.json();
    const {
      title,
      slug,
      shortDescription,
      description,
      originalPrice,
      salePrice,
      categoryId,
      platform,
      productType,
      compatibility,
      deliveryInstructions,
      availability,
      stockQuantity,
      isFeatured,
      isPublished,
      isArchived,
      displayOrder,
      images,
      attributes,
      configurations,
    } = body;

    const orig = Number(originalPrice);
    let sale =
      salePrice !== undefined && salePrice !== null && salePrice !== ""
        ? Number(salePrice)
        : orig;

    if (isNaN(orig) || orig < 0) {
      return NextResponse.json({ error: "Regular price must be a non-negative number." }, { status: 400 });
    }

    if (isNaN(sale) || sale < 0) {
      sale = orig;
    }

    if (sale > orig) {
      return NextResponse.json({ error: "Sale price cannot exceed original price." }, { status: 400 });
    }

    const discountPercent = orig > 0 && sale < orig ? Math.round(((orig - sale) / orig) * 100) : 0;

    const ALLOWED_AVAILABILITY = new Set(["IN_STOCK", "OUT_OF_STOCK", "PRE_ORDER", "ON_REQUEST"]);
    const safeAvailability =
      typeof availability === "string" && ALLOWED_AVAILABILITY.has(availability)
        ? availability
        : undefined;

    const parsedStock =
      stockQuantity === undefined || stockQuantity === null || stockQuantity === ""
        ? undefined
        : parseInt(String(stockQuantity), 10);
    const safeStock =
      parsedStock !== undefined && Number.isFinite(parsedStock) && parsedStock >= 0
        ? parsedStock
        : undefined;

    const parsedDisplayOrder =
      displayOrder === undefined || displayOrder === null || displayOrder === ""
        ? undefined
        : parseInt(String(displayOrder), 10);
    const safeDisplayOrder =
      parsedDisplayOrder !== undefined && Number.isFinite(parsedDisplayOrder)
        ? parsedDisplayOrder
        : undefined;

    const sanitizedImages: Array<{ url: string; altText: string }> | undefined = Array.isArray(images)
      ? images
        .map((img: any) => {
          const rawUrl = typeof img === "string" ? img : img?.url;
          const safeUrl = sanitizeSafeUrl(rawUrl, { allowRelative: true });
          if (!safeUrl) return null;
          return {
            url: safeUrl,
            altText:
              typeof img === "object" && img?.altText
                ? sanitizeString(String(img.altText), 200)
                : sanitizeString(title, 200),
          };
        })
        .filter((x): x is { url: string; altText: string } => x !== null)
      : undefined;

    const sanitizedConfigs = Array.isArray(configurations)
      ? configurations
        .filter((c: any) => c && typeof c === "object" && typeof c.name === "string" && c.name.trim())
        .map((c: any, idx: number) => {
          const cfgOrig = Number(c.originalPrice);
          const cfgSale = c.salePrice !== undefined && c.salePrice !== "" ? Number(c.salePrice) : cfgOrig;
          const cfgStock = c.stockQuantity !== undefined && c.stockQuantity !== "" ? parseInt(String(c.stockQuantity), 10) : undefined;
          return {
            ...c,
            id: typeof c.id === "string" && c.id.trim() ? c.id.trim() : `cfg-${idx + 1}`,
            name: sanitizeString(c.name, 120),
            originalPrice: Number.isFinite(cfgOrig) && cfgOrig >= 0 ? cfgOrig : orig,
            salePrice: Number.isFinite(cfgSale) && cfgSale >= 0 ? cfgSale : orig,
            ...(Number.isFinite(cfgStock as number) && (cfgStock as number) >= 0 ? { stockQuantity: cfgStock } : {}),
          };
        })
      : undefined;

    const updated = await prisma.$transaction(async (tx: any) => {
      const prod = await tx.product.update({
        where: { id },
        data: {
          title: sanitizeString(title, 200),
          slug: slug?.trim()
            ? slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-")
            : undefined,
          shortDescription: shortDescription ? sanitizeString(shortDescription, 500) : null,
          description: sanitizeText(description, 10000),
          originalPrice: orig,
          salePrice: sale,
          discountPercent,
          categoryId,
          platform: platform ? sanitizeString(platform, 100) : null,
          productType: productType ? sanitizeString(productType, 100) : null,
          compatibility: compatibility ? sanitizeString(compatibility, 200) : null,
          deliveryInstructions: deliveryInstructions
            ? sanitizeText(deliveryInstructions, 5000)
            : null,
          ...(safeAvailability !== undefined ? { availability: safeAvailability } : {}),
          ...(safeStock !== undefined ? { stockQuantity: safeStock } : {}),
          isFeatured: Boolean(isFeatured),
          isPublished: Boolean(isPublished),
          ...(isArchived !== undefined ? { isArchived: Boolean(isArchived) } : {}),
          ...(safeDisplayOrder !== undefined ? { displayOrder: safeDisplayOrder } : {}),
        },
      });

        if (sanitizedImages !== undefined) {
          await tx.productImage.deleteMany({ where: { productId: id } });
            for (let idx = 0; idx < sanitizedImages.length; idx++) {
              const img = sanitizedImages[idx];
              await tx.productImage.create({
                data: {
                  productId: id,
                  url: img.url,
                  altText: img.altText || prod.title,
                  isPrimary: idx === 0,
                  displayOrder: idx,
                },
              });
            }
          }

          if (Array.isArray(attributes)) {
            await tx.productAttributeValue.deleteMany({
              where: {
                productId: id,
                attributeKey: { not: "configurations" },
              },
            });
            for (const attr of attributes) {
              if (attr.attributeKey && attr.value && attr.attributeKey !== "configurations") {
                await tx.productAttributeValue.create({
                  data: {
                    productId: id,
                    attributeKey: attr.attributeKey,
                    value: attr.value,
                  },
                });
              }
            }
          }

            if (sanitizedConfigs !== undefined) {
              await tx.productAttributeValue.deleteMany({
                where: { productId: id, attributeKey: "configurations" },
              });
                if (sanitizedConfigs.length > 0) {
                  await tx.productAttributeValue.create({
                    data: {
                      productId: id,
                      attributeKey: "configurations",
                      value: JSON.stringify(sanitizedConfigs),
                    },
                  });
                }
              }

              return prod;
            });

    await logAdminAudit(
      admin.id,
      "PRODUCT_UPDATED",
      `Product updated: ${updated.title} (${updated.id})`,
      getClientIp(req)
    );

    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "A product with this slug already exists." }, { status: 409 });
    }
    console.error("Failed to update product:", error);
    return NextResponse.json({ error: "Failed to update product." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("products");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
    }
    const existing = await prisma.product.findUnique({
      where: { id },
      include: { orderItems: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    // If product has been ordered in history, preserve historical order records and archive it
    if (existing.orderItems.length > 0) {
      await prisma.product.update({
        where: { id },
        data: {
          isArchived: true,
          isPublished: false,
        },
      });
      await logAdminAudit(
        admin.id,
        "PRODUCT_ARCHIVED",
        `Product ${existing.title} (${id}) archived because it is referenced in past orders.`
      );
      return NextResponse.json({
        success: true,
        message: "Product has been archived to preserve historical order records.",
      });
    }

    // Otherwise safely delete
    await prisma.product.delete({ where: { id } });
    await logAdminAudit(admin.id, "PRODUCT_DELETED", `Product ${existing.title} (${id}) deleted permanently.`);

    return NextResponse.json({ success: true, message: "Product deleted successfully." });
  } catch (error) {
    console.error("Failed to delete product:", error);
    return NextResponse.json({ error: "Failed to delete product." }, { status: 500 });
  }
}
