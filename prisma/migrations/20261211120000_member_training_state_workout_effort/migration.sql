ALTER TABLE "workout_set_logs"
ADD COLUMN "rir" DOUBLE PRECISION,
ADD COLUMN "rpe" DOUBLE PRECISION,
ADD COLUMN "duration_sec" INTEGER;

ALTER TABLE "workout_session_sets"
ADD COLUMN "rir" DOUBLE PRECISION,
ADD COLUMN "rpe" DOUBLE PRECISION;

CREATE TABLE "member_training_states" (
    "id" TEXT NOT NULL,
    "gym_id" TEXT NOT NULL,
    "member_user_id" TEXT NOT NULL,
    "client_updated_at_ms" BIGINT NOT NULL DEFAULT 0,
    "state" JSONB NOT NULL DEFAULT '{}',
    "prefs" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_training_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "member_training_states_member_user_id_gym_id_key" ON "member_training_states"("member_user_id", "gym_id");

CREATE INDEX "member_training_states_gym_id_idx" ON "member_training_states"("gym_id");

ALTER TABLE "member_training_states" ADD CONSTRAINT "member_training_states_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_training_states" ADD CONSTRAINT "member_training_states_member_user_id_fkey" FOREIGN KEY ("member_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;