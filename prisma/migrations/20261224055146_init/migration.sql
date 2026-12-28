-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "MailboxProvider" AS ENUM ('GOOGLE', 'MICROSOFT', 'SMTP_IMAP');

-- CreateEnum
CREATE TYPE "MailboxStatus" AS ENUM ('CONNECTING', 'ACTIVE', 'WARMING', 'PAUSED', 'ERROR', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "WarmupFolder" AS ENUM ('INBOX', 'SPAM', 'OTHER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "WarmupExchangeStatus" AS ENUM ('SCHEDULED', 'SENT', 'DELIVERED', 'OPENED', 'REPLIED', 'RESCUED', 'FAILED');

-- CreateEnum
CREATE TYPE "DeliverabilityTestStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "StepCondition" AS ENUM ('ALWAYS', 'NO_REPLY_YET', 'NO_OPEN_YET');

-- CreateEnum
CREATE TYPE "CampaignLeadStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'REPLIED', 'BOUNCED', 'UNSUBSCRIBED', 'PAUSED');

-- CreateEnum
CREATE TYPE "MessageDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'FAILED');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('INTERESTED', 'MEETING_BOOKED', 'MEETING_COMPLETED', 'WON', 'LOST');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailboxAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "provider" "MailboxProvider" NOT NULL,
    "status" "MailboxStatus" NOT NULL DEFAULT 'CONNECTING',
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN,
    "imapHost" TEXT,
    "imapPort" INTEGER,
    "encryptedPassword" TEXT,
    "oauthAccessTokenEnc" TEXT,
    "oauthRefreshTokenEnc" TEXT,
    "oauthAccountId" TEXT,
    "oauthExpiresAt" TIMESTAMP(3),
    "dailyCap" INTEGER NOT NULL DEFAULT 20,
    "rampStartPerDay" INTEGER NOT NULL DEFAULT 3,
    "rampIncrementPerDay" INTEGER NOT NULL DEFAULT 2,
    "rampUpDays" INTEGER NOT NULL DEFAULT 28,
    "warmupEnabled" BOOLEAN NOT NULL DEFAULT true,
    "sendingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "signatureHtml" TEXT,
    "minSendIntervalSec" INTEGER NOT NULL DEFAULT 45,
    "maxSendIntervalSec" INTEGER NOT NULL DEFAULT 240,
    "sendWindowStartHour" INTEGER NOT NULL DEFAULT 8,
    "sendWindowEndHour" INTEGER NOT NULL DEFAULT 18,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "healthScore" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailboxAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailboxDailyUsage" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "warmupSent" INTEGER NOT NULL DEFAULT 0,
    "campaignSent" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MailboxDailyUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarmupPool" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dailyVolumePerMailbox" INTEGER NOT NULL DEFAULT 5,
    "replyProbability" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "readDelayMinSec" INTEGER NOT NULL DEFAULT 60,
    "readDelayMaxSec" INTEGER NOT NULL DEFAULT 5400,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarmupPool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarmupPoolMember" (
    "id" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarmupPoolMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarmupExchange" (
    "id" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "fromMailboxId" TEXT NOT NULL,
    "toMailboxId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyText" TEXT NOT NULL,
    "messageId" TEXT,
    "status" "WarmupExchangeStatus" NOT NULL DEFAULT 'SCHEDULED',
    "landedFolder" "WarmupFolder" DEFAULT 'UNKNOWN',
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "rescuedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarmupExchange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeedInbox" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "provider" "MailboxProvider" NOT NULL,
    "label" TEXT,
    "smtpHost" TEXT,
    "imapHost" TEXT,
    "encryptedPassword" TEXT,
    "oauthRefreshTokenEnc" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "SeedInbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliverabilityTest" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyText" TEXT NOT NULL,
    "status" "DeliverabilityTestStatus" NOT NULL DEFAULT 'RUNNING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "inboxCount" INTEGER NOT NULL DEFAULT 0,
    "spamCount" INTEGER NOT NULL DEFAULT 0,
    "otherCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DeliverabilityTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliverabilityResult" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "seedId" TEXT NOT NULL,
    "landedFolder" "WarmupFolder" NOT NULL DEFAULT 'UNKNOWN',
    "spamTriggerWords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "DeliverabilityResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "dailyLimit" INTEGER NOT NULL DEFAULT 50,
    "sendWindowStartHour" INTEGER NOT NULL DEFAULT 8,
    "sendWindowEndHour" INTEGER NOT NULL DEFAULT 18,
    "sendDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
    "trackOpens" BOOLEAN NOT NULL DEFAULT true,
    "trackClicks" BOOLEAN NOT NULL DEFAULT true,
    "stopOnReply" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignMailbox" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,

    CONSTRAINT "CampaignMailbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SequenceStep" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "waitDays" INTEGER NOT NULL DEFAULT 3,
    "condition" "StepCondition" NOT NULL DEFAULT 'ALWAYS',

    CONSTRAINT "SequenceStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SequenceVariant" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'A',
    "weight" INTEGER NOT NULL DEFAULT 100,
    "subject" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,

    CONSTRAINT "SequenceVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "company" TEXT,
    "title" TEXT,
    "website" TEXT,
    "linkedin" TEXT,
    "phone" TEXT,
    "customFields" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignLead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "status" "CampaignLeadStatus" NOT NULL DEFAULT 'PENDING',
    "currentStepOrder" INTEGER NOT NULL DEFAULT 0,
    "nextSendAt" TIMESTAMP(3),
    "variantLabelByStep" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Thread" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "participantEmail" TEXT NOT NULL,
    "lastMessageAt" TIMESTAMP(3) NOT NULL,
    "folder" TEXT NOT NULL DEFAULT 'replies',

    CONSTRAINT "Thread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "threadId" TEXT,
    "mailboxId" TEXT NOT NULL,
    "campaignLeadId" TEXT,
    "variantId" TEXT,
    "direction" "MessageDirection" NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'QUEUED',
    "rfc822MessageId" TEXT,
    "inReplyTo" TEXT,
    "fromEmail" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "bodyText" TEXT,
    "trackingPixelId" TEXT,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "errorMessage" TEXT,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deal" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "ownerId" TEXT,
    "stage" "DealStage" NOT NULL DEFAULT 'INTERESTED',
    "valueCents" INTEGER DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "title" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3),
    "done" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "MailboxAccount_email_key" ON "MailboxAccount"("email");

-- CreateIndex
CREATE INDEX "MailboxAccount_provider_status_idx" ON "MailboxAccount"("provider", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MailboxDailyUsage_mailboxId_date_key" ON "MailboxDailyUsage"("mailboxId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "WarmupPoolMember_poolId_mailboxId_key" ON "WarmupPoolMember"("poolId", "mailboxId");

-- CreateIndex
CREATE INDEX "WarmupExchange_status_scheduledFor_idx" ON "WarmupExchange"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "WarmupExchange_toMailboxId_status_idx" ON "WarmupExchange"("toMailboxId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SeedInbox_email_key" ON "SeedInbox"("email");

-- CreateIndex
CREATE UNIQUE INDEX "DeliverabilityResult_testId_seedId_key" ON "DeliverabilityResult"("testId", "seedId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignMailbox_campaignId_mailboxId_key" ON "CampaignMailbox"("campaignId", "mailboxId");

-- CreateIndex
CREATE UNIQUE INDEX "SequenceStep_campaignId_order_key" ON "SequenceStep"("campaignId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_email_key" ON "Lead"("email");

-- CreateIndex
CREATE INDEX "CampaignLead_status_nextSendAt_idx" ON "CampaignLead"("status", "nextSendAt");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignLead_campaignId_leadId_key" ON "CampaignLead"("campaignId", "leadId");

-- CreateIndex
CREATE INDEX "Thread_mailboxId_lastMessageAt_idx" ON "Thread"("mailboxId", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_trackingPixelId_key" ON "Message"("trackingPixelId");

-- CreateIndex
CREATE INDEX "Message_mailboxId_status_idx" ON "Message"("mailboxId", "status");

-- CreateIndex
CREATE INDEX "Message_campaignLeadId_idx" ON "Message"("campaignLeadId");

-- CreateIndex
CREATE INDEX "Deal_stage_idx" ON "Deal"("stage");

-- AddForeignKey
ALTER TABLE "MailboxDailyUsage" ADD CONSTRAINT "MailboxDailyUsage_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarmupPoolMember" ADD CONSTRAINT "WarmupPoolMember_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "WarmupPool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarmupPoolMember" ADD CONSTRAINT "WarmupPoolMember_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarmupExchange" ADD CONSTRAINT "WarmupExchange_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "WarmupPool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarmupExchange" ADD CONSTRAINT "WarmupExchange_fromMailboxId_fkey" FOREIGN KEY ("fromMailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarmupExchange" ADD CONSTRAINT "WarmupExchange_toMailboxId_fkey" FOREIGN KEY ("toMailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverabilityTest" ADD CONSTRAINT "DeliverabilityTest_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverabilityResult" ADD CONSTRAINT "DeliverabilityResult_testId_fkey" FOREIGN KEY ("testId") REFERENCES "DeliverabilityTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverabilityResult" ADD CONSTRAINT "DeliverabilityResult_seedId_fkey" FOREIGN KEY ("seedId") REFERENCES "SeedInbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignMailbox" ADD CONSTRAINT "CampaignMailbox_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignMailbox" ADD CONSTRAINT "CampaignMailbox_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SequenceStep" ADD CONSTRAINT "SequenceStep_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SequenceVariant" ADD CONSTRAINT "SequenceVariant_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "SequenceStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignLead" ADD CONSTRAINT "CampaignLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignLead" ADD CONSTRAINT "CampaignLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Thread" ADD CONSTRAINT "Thread_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "Thread"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "MailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_campaignLeadId_fkey" FOREIGN KEY ("campaignLeadId") REFERENCES "CampaignLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "SequenceVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
