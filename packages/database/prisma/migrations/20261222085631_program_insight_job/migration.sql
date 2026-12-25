-- AlterTable
ALTER TABLE "AiProgramInsight" ADD COLUMN     "aiJobId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "AiProgramInsight_aiJobId_key" ON "AiProgramInsight"("aiJobId");
