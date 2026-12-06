const User = require("../../models/User");
const Leave = require("../../models/Leave");
const { GROQ_MODEL, getGroqClient } = require("../../utils/groqClient");

const formatDate = (value) => {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

const compactObject = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ""));

exports.handleCopilotQuery = async (query) => {
  const groq = getGroqClient();

  // Project only HR-relevant fields (exclude auth fields, avatars, internal IDs, and verbose policyEvidence blobs)
  const rawUsers = await User.find(
    {},
    "name email role department designation status joiningDate burnoutScore burnoutReason phoneNumber"
  ).lean();

  const rawLeaves = await Leave.find(
    {},
    "userId leaveType startDate endDate reason status applicantRole aiRecommendation aiReason aiConfidence workloadRisk workloadReason hrReviewedByName hrRemarks adminReviewedByName adminRemarks"
  )
    .populate("userId", "name department")
    .lean();

  const users = rawUsers.map((u) =>
    compactObject({
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      designation: u.designation,
      status: u.status,
      joiningDate: formatDate(u.joiningDate),
      burnoutScore: u.burnoutScore,
      burnoutReason: u.burnoutReason,
      phoneNumber: u.phoneNumber,
    })
  );

  const leaves = rawLeaves.map((l) =>
    compactObject({
      employee: l.userId?.name,
      department: l.userId?.department,
      applicantRole: l.applicantRole,
      leaveType: l.leaveType,
      startDate: formatDate(l.startDate),
      endDate: formatDate(l.endDate),
      status: l.status,
      reason: l.reason,
      aiRecommendation: l.aiRecommendation,
      aiConfidence: l.aiConfidence,
      aiReason: l.aiReason,
      workloadRisk: l.workloadRisk,
      workloadReason: l.workloadReason,
      hrReviewedBy: l.hrReviewedByName,
      hrRemarks: l.hrRemarks,
      adminReviewedBy: l.adminReviewedByName,
      adminRemarks: l.adminRemarks,
    })
  );

  const systemPrompt = `You are an HR Copilot AI. You have access to the company's employee data and leave data.
Answer the user's question based strictly on this data. Format your response cleanly using Markdown (e.g. lists, bold text). If the user asks for a specific list, provide it clearly.

EMPLOYEE DATA:
${JSON.stringify(users)}

LEAVE DATA:
${JSON.stringify(leaves)}
`;

  const chatCompletion = await groq.chat.completions.create({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: query },
    ],
    model: GROQ_MODEL,
    temperature: 0.1,
  });

  return chatCompletion.choices[0]?.message?.content || "Could not process request.";
};
