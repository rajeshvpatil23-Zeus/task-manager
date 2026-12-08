-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "companyId" TEXT;

-- CreateIndex
CREATE INDEX "Project_companyId_idx" ON "Project"("companyId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Link existing projects to pipeline companies with the same name
UPDATE "Project" p SET "companyId" = c."id"
FROM "Company" c
WHERE p."companyId" IS NULL AND c."orgId" = p."orgId" AND lower(c."name") = lower(p."companyName");
