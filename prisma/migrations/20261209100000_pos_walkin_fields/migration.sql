-- Additive only: POS walk-in fields (UOM, garment counts, remarks, pickup/delivery time, payment method).
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "uom" TEXT NOT NULL DEFAULT 'NOS';
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "posCategory" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "pickupTime" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryTime" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "uom" TEXT NOT NULL DEFAULT 'NOS';
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "measure" DECIMAL(65,30);
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "noOfClothes" INTEGER;
ALTER TABLE "order_items" ADD COLUMN IF NOT EXISTS "remark" TEXT;

-- Per-kg services bill by weight.
UPDATE "services" SET "uom" = 'KG' WHERE "name" ILIKE '%per kg%' OR "name" ILIKE '%(kg)%';
