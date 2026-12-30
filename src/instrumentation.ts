/**
 * Hook de arranque de Next. El trabajo real vive en instrumentation-node.ts
 * (import dinámico condicionado al runtime para que el bundler edge no
 * intente resolver dependencias de Node como `postgres`).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const {
      checkMediaDir,
      cleanupOrphanRuns,
      encryptLegacySecrets,
      resumeDispatch,
      resumeWebhooks,
    } = await import("./instrumentation-node");
    await checkMediaDir();
    await cleanupOrphanRuns();
    await encryptLegacySecrets();
    resumeDispatch();
    resumeWebhooks();
    (await import("./server/api-v1/webhook-worker")).startIntegrationWebhooks();
    (await import("./server/mailbox/worker")).startMailboxWorker();
    (await import("./server/label-worker")).startLabels();
    (await import("./server/feedback/worker")).startFeedbackWorker();
    (await import("./server/followup/worker")).startFollowups();
    (await import("./server/ai/team-wait")).startTeamWaits();
    (await import("./server/ai/supervisor-queue")).startSupervisor();
    (await import("./server/ai/knowledge")).startKnowledge();
    (await import("./server/ai/finance")).startFinance();
    (await import("./server/shop-orders/worker")).startShopOrdersWorker();

    (await import("./server/registration-worker")).startRegistrationConfirmations();
    (await import("./server/ai/audio-notes")).startAudioNotes();
    const { startScheduledChat } = await import("./server/agenda/scheduled-chat");
    startScheduledChat();
    (await import("./server/prospecting/outreach")).startProspectOutreach();
    (await import("./server/campaigns/worker")).startCampaigns();
    (await import("./server/email-marketing/worker")).startEmailMarketing();
    (await import("./server/birthdays/worker")).startBirthdays();
    (await import("./server/tasks/recurrence-worker")).startTaskSeries();
    (await import("./server/task-flows/worker")).startTaskFlows();
    (await import("./server/academy/worker")).startAcademyWorker();
    (await import("./server/marketing/connectors")).startMarketingSync();
    (await import("./server/marketing/paid-rules-worker")).startPaidRules();
    (await import("./server/marketing/paid-guard")).startPaidGuard();
    (await import("./server/marketing/reports")).startMarketingReports();
    (await import("./server/marketing/social-worker")).startSocialWorker();
    (await import("./server/marketing/comment-worker")).startCommentSync();
    (await import("./server/management/worker")).startManagement();
    (await import("./server/ai/mission-worker")).startMissions();
    (await import("./server/commerce/automation")).startCommerce();
    const {startPortal}=await import("./server/clientfence/workflows");
    startPortal();
    const { startBillingReminders } = await import("./server/asaas/reminders");
    startBillingReminders();
    (await import("./server/food/worker")).startFoodWorker();
    (await import("./server/proposals/fulfillment")).startProposalFulfillment();
    const {startFunnelConversions}=await import("./server/funnels/worker");
    startFunnelConversions();
    (await import("./server/prospecting/apify-worker")).startProspectingApify();
  }
}
