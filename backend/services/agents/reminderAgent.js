const Leave = require("../../models/Leave");
const Notification = require("../../models/Notification");
const User = require("../../models/User");
const { generateEmail } = require("./emailAgent");

exports.runReminderCheck = async () => {
  try {
    console.log("[Reminder Agent] Running automated checks...");

    // Check for pending leaves older than 24 hours
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const oldPendingLeaves = await Leave.find({ status: "Pending", createdAt: { $lte: twentyFourHoursAgo } });

    if (oldPendingLeaves.length > 0) {
      console.log(`[Reminder Agent] Found ${oldPendingLeaves.length} leaves pending for > 24 hours.`);

      const adminUser = await User.findOne({ role: "admin" }).select("_id email");
      const targetUserId = adminUser?._id || oldPendingLeaves[0].userId;

      await Notification.create({
        userId: targetUserId,
        title: "Reminder: Pending Leaves",
        message: `There are ${oldPendingLeaves.length} leave requests that have been pending for over 24 hours.`,
        type: "info"
      });

      // Draft reminder email (gracefully skipped if AI is unavailable)
      await generateEmail("Leave Reminder", {
        recipientEmail: adminUser?.email,
        details: `There are ${oldPendingLeaves.length} pending leaves requiring HR attention.`,
      });
    }

    console.log("[Reminder Agent] Check complete.");
    return { pendingCount: oldPendingLeaves.length };
  } catch (error) {
    console.error("Reminder Agent Error:", error.message || error);
    throw error;
  }
};
