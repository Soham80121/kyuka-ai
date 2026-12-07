import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import api from "../services/api";

export default function AnnouncementManager() {
  const [announcements, setAnnouncements] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    message: "",
    priority: "Normal",
    expiresAt: "",
  });

  const resetForm = () => {
    setEditingId(null);
    setFormData({ title: "", message: "", priority: "Normal", expiresAt: "" });
  };

  const openCreateModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (ann) => {
    setEditingId(ann._id);
    setFormData({
      title: ann.title || "",
      message: ann.message || "",
      priority: ann.priority || "Normal",
      expiresAt: ann.expiresAt ? new Date(ann.expiresAt).toISOString().slice(0, 10) : "",
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    resetForm();
  };

  const fetchAnnouncements = async () => {
    try {
      const { data } = await api.get("/api/announcements");
      setAnnouncements(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to fetch announcements", error);
      toast.error(error.response?.data?.message || "Failed to fetch announcements");
    }
  };

  useEffect(() => {
    fetchAnnouncements();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const payload = {
        ...formData,
        expiresAt: formData.expiresAt || null,
      };
      if (editingId) {
        await api.put(`/api/announcements/${editingId}`, payload);
        toast.success("Announcement updated successfully");
      } else {
        await api.post("/api/announcements", payload);
        toast.success("Announcement delivered successfully");
      }
      closeModal();
      fetchAnnouncements();
    } catch (error) {
      console.error("Failed to save announcement", error);
      toast.error(error.response?.data?.message || "Failed to save announcement");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this announcement?")) return;
    try {
      await api.delete(`/api/announcements/${id}`);
      toast.success("Announcement deleted");
      fetchAnnouncements();
    } catch (error) {
      console.error("Failed to delete announcement", error);
      toast.error(error.response?.data?.message || "Failed to delete announcement");
    }
  };

  const handleToggleStatus = async (id, currentStatus) => {
    try {
      await api.put(`/api/announcements/${id}`, { isActive: !currentStatus });
      toast.success(`Announcement ${currentStatus ? "deactivated" : "activated"}`);
      fetchAnnouncements();
    } catch (error) {
      console.error("Failed to update status", error);
      toast.error(error.response?.data?.message || "Failed to update announcement status");
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-gray-100 dark:border-slate-800 p-4 md:p-8 mb-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 sm:gap-0 mb-6">
        <h3 className="text-xl md:text-2xl font-bold text-gray-800 dark:text-darktext-primary">Announcement Management</h3>
        <button
          onClick={openCreateModal}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 md:px-5 py-2 rounded-xl transition font-medium text-sm md:text-base w-full sm:w-auto"
        >
          + Create Announcement
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[800px]">
          <thead className="bg-gray-50 dark:bg-slate-900/50 border-b border-gray-100 dark:border-slate-800">
            <tr>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted">Title</th>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted">Priority</th>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted">Created By</th>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted">Dates</th>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted">Status</th>
              <th className="p-4 font-semibold text-gray-600 dark:text-darktext-muted text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {announcements.length === 0 ? (
              <tr>
                <td colSpan="6" className="p-8 text-center text-gray-500 dark:text-darktext-muted italic">No announcements found.</td>
              </tr>
            ) : (
              announcements.map((ann) => {
                const isExpired = Boolean(ann.expiresAt && new Date(ann.expiresAt) < new Date());
                return (
                <tr key={ann._id} className="hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors">
                  <td className="p-4 font-medium text-gray-800 dark:text-darktext-primary">{ann.title}</td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                      ann.priority === 'Urgent' ? 'bg-red-100 text-red-700' :
                      ann.priority === 'Important' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {ann.priority}
                    </span>
                  </td>
                  <td className="p-4 text-sm text-gray-600 dark:text-darktext-muted">{ann.createdByName}</td>
                  <td className="p-4 text-sm text-gray-600 dark:text-darktext-muted">
                    <div>Created: {new Date(ann.createdAt).toLocaleDateString()}</div>
                    {ann.expiresAt && <div className="text-gray-400">Expires: {new Date(ann.expiresAt).toLocaleDateString()}</div>}
                  </td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                      !ann.isActive
                        ? 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-darktext-muted'
                        : isExpired
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-green-100 text-green-700'
                    }`}>
                      {!ann.isActive ? 'Inactive' : isExpired ? 'Expired' : 'Active'}
                    </span>
                  </td>
                  <td className="p-4 text-right space-x-3 whitespace-nowrap">
                    <button
                      onClick={() => openEditModal(ann)}
                      className="text-sm font-medium text-blue-600 hover:text-blue-800"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleToggleStatus(ann._id, ann.isActive)}
                      className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
                    >
                      {ann.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      onClick={() => handleDelete(ann._id)}
                      className="text-sm font-medium text-red-600 hover:text-red-800"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen &&
        createPortal(
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md p-6 shadow-xl border border-slate-200 dark:border-slate-800">
              <h3 className="text-2xl font-bold mb-4 text-gray-800 dark:text-darktext-primary">
                {editingId ? "Edit Announcement" : "New Announcement"}
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-darktext-secondary">Title</label>
                  <input
                    type="text"
                    required
                    className="w-full p-3 border border-gray-300 dark:border-slate-700 dark:bg-slate-800 dark:text-darktext-primary rounded-xl"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-darktext-secondary">Message</label>
                  <textarea
                    required
                    className="w-full p-3 border border-gray-300 dark:border-slate-700 dark:bg-slate-800 dark:text-darktext-primary rounded-xl h-24"
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  ></textarea>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-darktext-secondary">Priority</label>
                    <select
                      className="w-full p-3 border border-gray-300 dark:border-slate-700 dark:bg-slate-800 dark:text-darktext-primary rounded-xl"
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    >
                      <option value="Normal">Normal</option>
                      <option value="Important">Important</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-darktext-secondary">Expiry Date (Optional)</label>
                    <input
                      type="date"
                      className="w-full p-3 border border-gray-300 dark:border-slate-700 dark:bg-slate-800 dark:text-darktext-primary rounded-xl"
                      value={formData.expiresAt}
                      onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-4">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-5 py-2 text-gray-600 dark:text-darktext-muted hover:bg-gray-100 dark:bg-slate-800 rounded-xl font-medium transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 font-medium transition"
                  >
                    {isSubmitting ? (editingId ? "Saving..." : "Creating...") : (editingId ? "Save Changes" : "Create")}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
