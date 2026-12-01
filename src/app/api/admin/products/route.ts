import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { extractConfigurations } from "@/lib/configurations";
import { sanitizeString, sanitizeText, sanitizeSafeUrl } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";

export async function GET(req: Request) {
  try {
    const auth = await requireAdmin("products");
    if (!auth.authorized) return auth.response;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const categoryId = searchParams.get("categoryId") || "ALL";
    const status = searchParams.get("status") || "ALL";

    const where: any = {};
    if (categoryId !== "ALL") {
      where.categoryId = categoryId;
    }
    if (status === "PUBLISHED") {
      where.isPublished = true;
      where.isArchived = false;
    } else if (status === "UNPUBLISHED") {
      where.isPublished = false;
      where.isArchived = false;
    } else if (status === "ARCHIVED") {
      where.isArchived = true;
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
        { platform: { contains: search, mode: "insensitive" } },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
      include: {
        category: { select: { id: true, name: true } },
        images: { orderBy: { displayOrder: "asc" } },
        attributeValues: true,
      },
    });

    const mappedProducts = products.map((prod: any) => ({
      ...prod,
      configurations: extractConfigurations(prod),
    }));

    return NextResponse.json({ success: true, products: mappedProducts });
  } catch (error) {
    console.error("Failed to fetch products:", error);
    return NextResponse.json({ error: "Failed to load products." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("products");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const body = await req.json();
    const {
      title,
      slug: customSlug,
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
      images,
      attributes,
      configurations,
    } = body;

    if (!title || !description || !categoryId) {
      return NextResponse.json({ error: "Title, description, and category are required." }, { status: 400 });
    }

    const orig = Number(originalPrice);
    let sale =
      salePrice !== undefined && salePrice !== null && salePrice !== ""
        ? Number(salePrice)
        : orig;

    if (isNaN(orig) || orig < 0) {
      return NextResponse.json({ error: "Regular price must be a valid non-negative number." }, { status: 400 });
    }

    if (isNaN(sale) || sale < 0) {
      sale = orig;
    }

    if (sale > orig) {
      return NextResponse.json({ error: "Sale price cannot be greater than original regular price." }, { status: 400 });
    }

    // Server-side discount calculation: ((orig - sale) / orig) * 100
    const discountPercent = orig > 0 && sale < orig ? Math.round(((orig - sale) / orig) * 100) : 0;

    let slug = customSlug?.trim()
      ? customSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")
      : title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");

    // Ensure unique slug
    let uniqueSlug = slug;
    let counter = 1;
    while (await prisma.product.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    const ALLOWED_AVAILABILITY = new Set(["IN_STOCK", "OUT_OF_STOCK", "PRE_ORDER", "ON_REQUEST"]);
    const safeAvailability =
      typeof availability === "string" && ALLOWED_AVAILABILITY.has(availability)
        ? availability
        : "IN_STOCK";

    const parsedStock =
      stockQuantity === undefined || stockQuantity === null || stockQuantity === ""
        ? 999
        : parseInt(String(stockQuantity), 10);
    const safeStock = Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : 999;

    const sanitizedImages: Array<{ url: string; altText: string }> = [];
    if (Array.isArray(images)) {
      for (const img of images) {
        const rawUrl = typeof img === "string" ? img : img?.url;
        const safeUrl = sanitizeSafeUrl(rawUrl, { allowRelative: true });
        if (safeUrl) {
          sanitizedImages.push({
            url: safeUrl,
            altText: typeof img === "object" && img?.altText ? sanitizeString(String(img.altText), 200) : sanitizeString(title, 200),
          });
        }
      }
    }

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
      : [];

    const newProduct = await prisma.$transaction(async (tx: any) => {
      const product = await tx.product.create({
        data: {
          title: sanitizeString(title, 200),
          slug: uniqueSlug,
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
          availability: safeAvailability,
          stockQuantity: safeStock,
          isFeatured: Boolean(isFeatured),
          isPublished: isPublished !== undefined ? Boolean(isPublished) : true,
          isArchived: false,
        },
      });

          if (sanitizedImages.length > 0) {
            for (let idx = 0; idx < sanitizedImages.length; idx++) {
              const img = sanitizedImages[idx];
              await tx.productImage.create({
                data: {
                  productId: product.id,
                  url: img.url,
                  altText: img.altText || product.title,
                  isPrimary: idx === 0,
                  displayOrder: idx,
                },
              });
            }
          }

          if (Array.isArray(attributes) && attributes.length > 0) {
            for (const attr of attributes) {
              if (attr.attributeKey && attr.value && attr.attributeKey !== "configurations") {
                await tx.productAttributeValue.create({
                  data: {
                    productId: product.id,
                    attributeKey: attr.attributeKey,
                    value: attr.value,
                  },
                });
              }
            }
          }

            if (sanitizedConfigs.length > 0) {
              await tx.productAttributeValue.create({
                data: {
                  productId: product.id,
                  attributeKey: "configurations",
                  value: JSON.stringify(sanitizedConfigs),
                },
              });
            }

            return product;
          });

    await logAdminAudit(
      admin.id,
      "PRODUCT_CREATED",
      `Product created: ${newProduct.title} (${newProduct.id})`,
      getClientIp(req)
    );

    return NextResponse.json({ success: true, product: newProduct });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "A product with this slug already exists." }, { status: 409 });
    }
    console.error("Failed to create product:", error);
    return NextResponse.json({ error: "Failed to create product." }, { status: 500 });
  }
}
