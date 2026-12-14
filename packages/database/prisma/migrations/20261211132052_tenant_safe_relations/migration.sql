-- DropForeignKey
ALTER TABLE "AiHabitAdjustment" DROP CONSTRAINT "AiHabitAdjustment_habitId_fkey";

-- DropForeignKey
ALTER TABLE "AiJob" DROP CONSTRAINT "AiJob_userId_fkey";

-- DropForeignKey
ALTER TABLE "AiRecommendation" DROP CONSTRAINT "AiRecommendation_lifeAreaId_fkey";

-- DropForeignKey
ALTER TABLE "AiRecommendation" DROP CONSTRAINT "AiRecommendation_userId_fkey";

-- DropForeignKey
ALTER TABLE "AiWeeklyInsight" DROP CONSTRAINT "AiWeeklyInsight_userId_fkey";

-- DropForeignKey
ALTER TABLE "Habit" DROP CONSTRAINT "Habit_lifeAreaId_fkey";

-- DropForeignKey
ALTER TABLE "Habit" DROP CONSTRAINT "Habit_userId_fkey";

-- DropForeignKey
ALTER TABLE "HabitCheckIn" DROP CONSTRAINT "HabitCheckIn_habitId_fkey";

-- DropForeignKey
ALTER TABLE "Organization" DROP CONSTRAINT "Organization_createdById_fkey";

-- DropForeignKey
ALTER TABLE "SharingConsent" DROP CONSTRAINT "SharingConsent_userId_fkey";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "UserProfile" DROP CONSTRAINT "UserProfile_userId_fkey";

-- AlterTable
ALTER TABLE "LifeArea" ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "userId" TEXT,
ALTER COLUMN "key" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Habit_id_organizationId_userId_key" ON "Habit"("id", "organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "LifeArea_id_organizationId_key" ON "LifeArea"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "LifeArea_userId_name_key" ON "LifeArea"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "User_id_organizationId_key" ON "User"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_organizationId_key" ON "UserProfile"("userId", "organizationId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LifeArea" ADD CONSTRAINT "LifeArea_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_lifeAreaId_organizationId_fkey" FOREIGN KEY ("lifeAreaId", "organizationId") REFERENCES "LifeArea"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitCheckIn" ADD CONSTRAINT "HabitCheckIn_habitId_organizationId_userId_fkey" FOREIGN KEY ("habitId", "organizationId", "userId") REFERENCES "Habit"("id", "organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharingConsent" ADD CONSTRAINT "SharingConsent_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiRecommendation" ADD CONSTRAINT "AiRecommendation_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiRecommendation" ADD CONSTRAINT "AiRecommendation_lifeAreaId_organizationId_fkey" FOREIGN KEY ("lifeAreaId", "organizationId") REFERENCES "LifeArea"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiHabitAdjustment" ADD CONSTRAINT "AiHabitAdjustment_habitId_organizationId_userId_fkey" FOREIGN KEY ("habitId", "organizationId", "userId") REFERENCES "Habit"("id", "organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiWeeklyInsight" ADD CONSTRAINT "AiWeeklyInsight_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiJob" ADD CONSTRAINT "AiJob_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
