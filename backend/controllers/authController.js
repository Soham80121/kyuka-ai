const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Notification = require("../models/Notification");


// Login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error("Auth configuration error: JWT_SECRET is not set.");
      return res.status(500).json({
        message: "Authentication service is not configured.",
      });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        message: "Account not found. Please contact your HR Administrator.",
      });
    }

    if (user.status === "Inactive") {
      return res.status(403).json({
        message: "Account disabled. Please contact your HR Administrator.",
      });
    }

    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(400).json({
        message: "Invalid credentials",
      });
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        name: user.name,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    const { password: _, ...safeUser } = user.toObject();

    // Create a login notification
    await Notification.create({
      userId: user._id,
      title: "New Login",
      message: "Your account was recently logged into.",
      type: "info",
    });

    return res.json({
      message: "Login successful",
      token,
      user: safeUser,
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({
      message: process.env.NODE_ENV === "production" ? "Unable to complete login." : error.message,
    });
  }
};

// Get Profile
exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    return res.json(user);
  } catch (error) {
    console.error("Get profile error:", error.message);
    return res.status(500).json({
      message: process.env.NODE_ENV === "production" ? "Unable to fetch profile." : error.message,
    });
  }
};