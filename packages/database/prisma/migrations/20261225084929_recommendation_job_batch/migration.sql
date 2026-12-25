-- AlterTable
ALTER TABLE "AiRecommendation" ADD COLUMN     "aiJobId" TEXT;

-- CreateIndex
CREATE INDEX "AiRecommendation_aiJobId_idx" ON "AiRecommendation"("aiJobId");

-- AddForeignKey
ALTER TABLE "AiRecommendation" ADD CONSTRAINT "AiRecommendation_aiJobId_fkey" FOREIGN KEY ("aiJobId") REFERENCES "AiJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
