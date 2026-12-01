import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractConfigurations } from "@/lib/configurations";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

export async function GET(req: Request) {
  try {
    const ip = getClientIp(req);
    const rateCheck = checkRateLimit(`products_search_${ip}`, 120, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many search requests. Please slow down." },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSec || 60) },
        }
      );
    }

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search")?.trim() || "").slice(0, 120);
    const category = searchParams.get("category") || "ALL";
    const sort = searchParams.get("sort") || "featured";
    const rawMinPrice = searchParams.get("minPrice");
    const rawMaxPrice = searchParams.get("maxPrice");
    const parsedMinPrice = rawMinPrice !== null && rawMinPrice.trim() !== "" ? Number(rawMinPrice) : null;
    const parsedMaxPrice = rawMaxPrice !== null && rawMaxPrice.trim() !== "" ? Number(rawMaxPrice) : null;
    const minPrice = parsedMinPrice !== null && Number.isFinite(parsedMinPrice) && parsedMinPrice >= 0 ? parsedMinPrice : null;
    const maxPrice = parsedMaxPrice !== null && Number.isFinite(parsedMaxPrice) && parsedMaxPrice >= 0 ? parsedMaxPrice : null;
    const discountedOnly = searchParams.get("discounted") === "true";
    const availability = searchParams.get("availability") || "ALL";
    const platform = searchParams.get("platform") || "ALL";
    const productType = searchParams.get("productType") || "ALL";
    const page = Math.min(1000, Math.max(1, parseInt(searchParams.get("page") || "1") || 1));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "16") || 16));
    const skip = (page - 1) * limit;

    const where: any = {
      isPublished: true,
      isArchived: false,
    };

    const andClauses: any[] = [];

    if (category !== "ALL") {
      andClauses.push({
        OR: [
          { category: { slug: category } },
          { categoryId: category },
        ],
      });
    }

    if (platform !== "ALL") {
      where.platform = platform;
    }

    if (productType !== "ALL") {
      where.productType = productType;
    }

    if (availability === "IN_STOCK") {
      where.availability = "IN_STOCK";
    }

    if (discountedOnly) {
      where.discountPercent = { gt: 0 };
    }

    if (minPrice !== null || maxPrice !== null) {
      where.salePrice = {};
      if (minPrice !== null) where.salePrice.gte = minPrice;
      if (maxPrice !== null) where.salePrice.lte = maxPrice;
    }

    if (search) {
      andClauses.push({
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { shortDescription: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { platform: { contains: search, mode: "insensitive" } },
          { compatibility: { contains: search, mode: "insensitive" } },
          { productType: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    // Dynamic attribute filtering (e.g. ?attr_region=Global)
    searchParams.forEach((val, key) => {
      if (key.startsWith("attr_") && val) {
        const attrKey = key.replace("attr_", "");
        andClauses.push({
          attributeValues: {
            some: {
              attributeKey: attrKey,
              value: val,
            },
          },
        });
      }
    });

      if (andClauses.length > 0) {
        where.AND = andClauses;
      }

      // Order By
      let orderBy: any = [{ displayOrder: "asc" }, { createdAt: "desc" }];
      if (sort === "price-asc") {
        orderBy = { salePrice: "asc" };
      } else if (sort === "price-desc") {
        orderBy = { salePrice: "desc" };
      } else if (sort === "newest") {
        orderBy = { createdAt: "desc" };
      } else if (sort === "name") {
        orderBy = { title: "asc" };
      } else if (sort === "featured") {
        orderBy = [{ isFeatured: "desc" }, { displayOrder: "asc" }, { createdAt: "desc" }];
      }

      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          skip,
          take: limit,
          orderBy,
          include: {
            category: { select: { id: true, name: true, slug: true } },
            images: { orderBy: { displayOrder: "asc" } },
            attributeValues: true,
          },
        }),
        prisma.product.count({ where }),
      ]);

      const mappedProducts = products.map((prod: any) => ({
        ...prod,
        configurations: extractConfigurations(prod),
      }));

          return NextResponse.json(
            {
              success: true,
              products: mappedProducts,
              pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
              },
            },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } }
    );
    } catch (error) {
      console.error("Public products fetch error:", error);
      return NextResponse.json({ error: "Failed to fetch products." }, { status: 500 });
    }
  }
