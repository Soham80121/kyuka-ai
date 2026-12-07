const User = require("../models/User");
const Policy = require("../models/Policy");
const AIQuery = require("../models/AIQuery");
const Leave = require("../models/Leave");
const { deduplicateLeaves } = require("./leaveController");

exports.getStats = async (req, res) => {
  try {
    let userQuery = {};
    if (req.user.role === "admin") {
      userQuery = { role: { $in: ["hr", "employee"] } };
    } else if (req.user.role === "hr") {
      userQuery = { role: "employee" };
    } else {
      userQuery = { _id: req.user.id }; // Fallback
    }

    const totalEmployees = await User.countDocuments(userQuery);
    const totalPolicies = await Policy.countDocuments();
    const totalAiQueries = await AIQuery.countDocuments();

    // Fetch pending leaves with user populated so orphaned/duplicate records are excluded consistently
    const rawPendingLeaves = await Leave.find({ status: "Pending" })
      .populate("userId", "role")
      .sort({ createdAt: -1 });

    const scopedPendingLeaves = rawPendingLeaves.filter((leave) => {
      if (!leave.userId) return false;
      if (String(leave.userId._id) === String(req.user.id)) return false;
      if (req.user.role === "hr") {
        const applicantRole = leave.applicantRole || leave.userId.role;
        return applicantRole === "employee";
      }
      return true;
    });

    const pendingLeaveRequests = deduplicateLeaves(scopedPendingLeaves).length;

    const recentPolicies = await Policy.find()
      .select("title uploadedAt")
      .sort({ uploadedAt: -1 })
      .limit(5);

    res.setHeader("Cache-Control", "private, no-store");
    return res.json({
      totalEmployees,
      totalPolicies,
      totalAiQueries,
      pendingLeaveRequests,
      recentPolicies
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.getWeeklyAIQueries = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(23, 59, 59, 999); // End of today

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(today.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0); // Start of 7 days ago

    // Fetch queries from the last 7 days
    const queryFilter = {
      timestamp: {
        $gte: sevenDaysAgo,
        $lte: today
      }
    };
    
    // If not admin, only fetch their own queries
    if (req.user.role !== "admin") {
      queryFilter.userId = req.user.id;
    }

    const queries = await AIQuery.find(queryFilter);

    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const results = [];

    // Initialize the last 7 days array
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      results.push({
        day: days[d.getDay()],
        queries: 0,
        dateString: d.toISOString().split("T")[0] // Used for matching
      });
    }

    // Populate queries count
    queries.forEach(q => {
      const dateStr = new Date(q.timestamp).toISOString().split("T")[0];
      const resultObj = results.find(r => r.dateString === dateStr);
      if (resultObj) {
        resultObj.queries += 1;
      }
    });

    // Remove the dateString helper field before sending
    const finalResults = results.map(({ day, queries }) => ({ day, queries }));

    res.setHeader("Cache-Control", "private, no-store");
    res.json(finalResults);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getEmployeeStats = async (req, res) => {
  try {
    const totalPolicies = await Policy.countDocuments();
    
    const myQueries = await AIQuery.countDocuments({ userId: req.user.id });

    const recentPolicies = await Policy.find()
      .select("title uploadedAt")
      .sort({ uploadedAt: -1 })
      .limit(5);

    const currentUser = await User.findById(req.user.id).select("burnoutScore burnoutReason");

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      totalPolicies,
      totalAiQueries: myQueries,
      recentPolicies,
      burnoutScore: currentUser?.burnoutScore || "Low",
      burnoutReason: currentUser?.burnoutReason || ""
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getAlerts = async (req, res) => {
  try {
    const highBurnoutUsers = await User.find({ burnoutScore: "High" }).select("name department burnoutReason");
    
    res.json({
      highBurnoutUsers,
      highRiskLeaves: [] // Frontend handles this separately now
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
