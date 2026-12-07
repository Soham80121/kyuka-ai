const Announcement = require("../models/Announcement");
const Notification = require("../models/Notification");
const User = require("../models/User");

const normalizeExpiresAt = (value) => {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  // Date-only values from <input type="date"> should remain active through the end of that day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T23:59:59.999Z`);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

exports.createAnnouncement = async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const message = String(req.body.message || "").trim();
    const { priority, expiresAt } = req.body;

    if (!title || !message) {
      return res.status(400).json({ message: "Title and message are required." });
    }

    const announcement = new Announcement({
      title,
      message,
      priority: priority || "Normal",
      createdBy: req.user.id,
      createdByName: req.user.name || "Admin",
      expiresAt: normalizeExpiresAt(expiresAt),
    });

    await announcement.save();

    // Create notifications for HR and Employees
    const targetUsers = await User.find({ role: { $in: ["hr", "employee"] } }).select("_id");
    
    if (targetUsers.length > 0) {
      const notifications = targetUsers.map((user) => ({
        userId: user._id,
        title: "📢 New Announcement",
        message: title,
        type: "info",
      }));
      await Notification.insertMany(notifications);
    }

    return res.status(201).json(announcement);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.getAnnouncements = async (req, res) => {
  try {
    let query = {};
    
    // Non-admins can only see active announcements that haven't expired
    if (req.user.role !== "admin") {
      query.isActive = true;
      query.$or = [
        { expiresAt: null },
        { expiresAt: { $exists: false } },
        { expiresAt: { $gte: new Date() } }
      ];
    }

    const announcements = await Announcement.find(query).sort({ createdAt: -1 });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json(announcements);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.updateAnnouncement = async (req, res) => {
  try {
    const { title, message, priority, expiresAt, isActive } = req.body;
    
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found" });
    }

    announcement.title = title || announcement.title;
    announcement.message = message || announcement.message;
    announcement.priority = priority || announcement.priority;
    if (expiresAt !== undefined) announcement.expiresAt = normalizeExpiresAt(expiresAt);
    if (isActive !== undefined) announcement.isActive = isActive;

    await announcement.save();
    res.json(announcement);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found" });
    }

    await announcement.deleteOne();
    res.json({ message: "Announcement deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
