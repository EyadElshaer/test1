-- =============================================================================
-- PREMIKEYS ADDITIVE PERFORMANCE & INTEGRITY INDEXES (IDEMPOTENT)
-- =============================================================================
-- Safe to run against production PostgreSQL without dropping or locking data.
-- Matches non-destructive indexes declared in prisma/schema.prisma.
-- =============================================================================

CREATE INDEX IF NOT EXISTS "PaymentMethod_isActive_displayOrder_idx"
  ON "PaymentMethod" ("isActive", "displayOrder");

CREATE INDEX IF NOT EXISTS "PromoCodeUsage_promoCodeId_customerPhone_idx"
  ON "PromoCodeUsage" ("promoCodeId", "customerPhone");

CREATE INDEX IF NOT EXISTS "PromoCodeUsage_promoCodeId_customerEmail_idx"
  ON "PromoCodeUsage" ("promoCodeId", "customerEmail");

CREATE INDEX IF NOT EXISTS "PromoCodeUsage_orderId_idx"
  ON "PromoCodeUsage" ("orderId");

CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx"
  ON "Order" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "Order_createdAt_idx"
  ON "Order" ("createdAt");

CREATE INDEX IF NOT EXISTS "Order_userId_createdAt_idx"
  ON "Order" ("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "Order_paymentScreenshotUrl_idx"
  ON "Order" ("paymentScreenshotUrl");

CREATE INDEX IF NOT EXISTS "Order_paymentReference_idx"
  ON "Order" ("paymentReference");

CREATE INDEX IF NOT EXISTS "RefundRequest_status_createdAt_idx"
  ON "RefundRequest" ("status", "createdAt");

CREATE INDEX IF NOT EXISTS "UploadedFile_category_createdAt_idx"
  ON "UploadedFile" ("category", "createdAt");
