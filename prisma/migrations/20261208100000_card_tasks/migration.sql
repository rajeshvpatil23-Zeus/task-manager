-- CreateTable
CREATE TABLE "CardTask" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "companyId" TEXT,
    "projectId" TEXT,
    "title" TEXT NOT NULL,
    "assigneeId" TEXT,
    "dueDate" DATE,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CardTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CardTask_companyId_idx" ON "CardTask"("companyId");

-- CreateIndex
CREATE INDEX "CardTask_projectId_idx" ON "CardTask"("projectId");

-- CreateIndex
CREATE INDEX "CardTask_assigneeId_done_idx" ON "CardTask"("assigneeId", "done");

-- AddForeignKey
ALTER TABLE "CardTask" ADD CONSTRAINT "CardTask_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTask" ADD CONSTRAINT "CardTask_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTask" ADD CONSTRAINT "CardTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTask" ADD CONSTRAINT "CardTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTask" ADD CONSTRAINT "CardTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CardTask" ENABLE ROW LEVEL SECURITY;
