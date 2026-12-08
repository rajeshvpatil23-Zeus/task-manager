-- CreateEnum
CREATE TYPE "AccessScope" AS ENUM ('ALL', 'OWN');

-- AlterTable
ALTER TABLE "BoardAccess" ADD COLUMN     "scope" "AccessScope" NOT NULL DEFAULT 'ALL';

