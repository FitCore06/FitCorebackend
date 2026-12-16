-- CreateTable
CREATE TABLE "platform_users" (
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "athra_gym_plans" (
    "gym_id" TEXT NOT NULL,
    "plan_status" TEXT NOT NULL DEFAULT 'trial',
    "started_at" TIMESTAMP(3),
    "paid_at" TIMESTAMP(3),
    "amount_inr" INTEGER,
    "renews_at" TIMESTAMP(3),
    "notes" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "athra_gym_plans_pkey" PRIMARY KEY ("gym_id")
);

-- CreateTable
CREATE TABLE "gym_promo_consents" (
    "gym_id" TEXT NOT NULL,
    "partner_promos_ok" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gym_promo_consents_pkey" PRIMARY KEY ("gym_id")
);

-- CreateTable
CREATE TABLE "platform_campaigns" (
    "id" TEXT NOT NULL,
    "brand_name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "cta_url" TEXT,
    "audience" JSONB NOT NULL,
    "gym_ids" JSONB,
    "status" TEXT NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "result_counts" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "platform_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_campaigns_created_at_idx" ON "platform_campaigns"("created_at");

-- AddForeignKey
ALTER TABLE "platform_users" ADD CONSTRAINT "platform_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athra_gym_plans" ADD CONSTRAINT "athra_gym_plans_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gym_promo_consents" ADD CONSTRAINT "gym_promo_consents_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_campaigns" ADD CONSTRAINT "platform_campaigns_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
