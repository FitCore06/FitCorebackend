-- AlterTable
ALTER TABLE "athra_gym_plans" ADD COLUMN "razorpay_order_id" TEXT,
ADD COLUMN "razorpay_payment_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "athra_gym_plans_razorpay_order_id_key" ON "athra_gym_plans"("razorpay_order_id");

-- AlterTable
ALTER TABLE "platform_campaigns" ADD COLUMN "image_mime_type" TEXT,
ADD COLUMN "image_data" TEXT;
