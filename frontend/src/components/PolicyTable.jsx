import {
  EyeIcon,
  ArrowDownTrayIcon,
  TrashIcon,
  DocumentTextIcon,
} from "@heroicons/react/24/outline";
import { useState, useEffect, useRef, useCallback } from "react";
import ConfirmModal from "./ConfirmModal";
import toast from "react-hot-toast";
import SearchBar from "./SearchBar";
import api from "../services/api";
import { useNavigate } from "react-router-dom";

export default function PolicyTable({ refreshTrigger }) {
  const [policies, setPolicies] = useState([]);
  const [policyToDelete, setPolicyToDelete] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingFileId, setLoadingFileId] = useState(null);
  const activeBlobUrlsRef = useRef(new Set());
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const navigate = useNavigate();

  const revokeBlobUrl = useCallback((url) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    activeBlobUrlsRef.current.delete(url);
  }, []);

  useEffect(() => {
    const urls = activeBlobUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const fetchPolicies = async () => {
    try {
      const response = await api.get("/api/policies");
      setPolicies(response.data);
    } catch (error) {
      toast.error("Failed to fetch policies");
    }
  };

  useEffect(() => {
    fetchPolicies();
  }, [refreshTrigger]);

  const fetchAuthenticatedPdfBlob = async (policy) => {
    const token = localStorage.getItem("token");
    if (!token) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      navigate("/login", { replace: true });
      throw new Error("Authentication required. Please log in again.");
    }

    const baseUrl = (api.defaults.baseURL || "").replace(/\/$/, "");
    const response = await fetch(`${baseUrl}/api/policies/${policy._id}/file`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      navigate("/login", { replace: true });
      throw new Error("Session expired. Please log in again.");
    }

    if (!response.ok) {
      let message = "Failed to load policy PDF";
      try {
        const errData = await response.json();
        if (errData?.message) message = errData.message;
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    const pdfBlob = blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
    const blobUrl = URL.createObjectURL(pdfBlob);
    activeBlobUrlsRef.current.add(blobUrl);
    return blobUrl;
  };

  const handleViewPolicy = async (policy) => {
    if (loadingFileId === policy._id) return;
    setLoadingFileId(policy._id);

    // Open blank tab synchronously on user click to prevent popup blocking
    const previewTab = window.open("", "_blank");
    if (previewTab) {
      previewTab.opener = null;
    }

    try {
      const blobUrl = await fetchAuthenticatedPdfBlob(policy);
      if (previewTab && !previewTab.closed) {
        previewTab.location.href = blobUrl;
      } else {
        const opened = window.open(blobUrl, "_blank", "noopener,noreferrer");
        if (!opened) {
          toast.error("Popup blocked. Use the download button to save the PDF.");
          revokeBlobUrl(blobUrl);
          return;
        }
      }

      setTimeout(() => revokeBlobUrl(blobUrl), 60000);
    } catch (error) {
      if (previewTab && !previewTab.closed) {
        previewTab.close();
      }
      toast.error(error.message || "Failed to open policy PDF");
    } finally {
      setLoadingFileId(null);
    }
  };

  const handleDownloadPolicy = async (policy) => {
    if (loadingFileId === policy._id) return;
    setLoadingFileId(policy._id);

    try {
      const blobUrl = await fetchAuthenticatedPdfBlob(policy);
      const rawName = policy.filename || `${policy.title || "policy"}.pdf`;
      const downloadName = rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName}.pdf`;

      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => revokeBlobUrl(blobUrl), 1000);
    } catch (error) {
      toast.error(error.message || "Failed to download policy PDF");
    } finally {
      setLoadingFileId(null);
    }
  };

  const handleDelete = async () => {
    if (!policyToDelete) return;
    try {
      await api.delete(`/api/policies/${policyToDelete._id}`);
      toast.success("Policy deleted successfully");
      setPolicyToDelete(null);
      fetchPolicies();
    } catch (error) {
      toast.error("Failed to delete policy");
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-lg mt-8 p-8">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-darktext-primary">Uploaded Policies</h2>
        <button onClick={() => navigate('/policies')} className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl transition">View All</button>
      </div>
      <SearchBar placeholder="Search Policy..." className="mb-6" onChange={(e) => setSearchQuery(e.target.value)} />
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b dark:border-slate-800 text-slate-700 dark:text-darktext-primary">
              <th className="text-left py-4 pr-4">Policy</th>
              <th className="text-left py-4 px-3 whitespace-nowrap">Uploaded</th>
              <th className="text-left py-4 px-3 whitespace-nowrap">Status</th>
              <th className="text-center py-4 pl-4 whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody>
            {policies.filter(policy => policy.title.toLowerCase().includes(searchQuery.toLowerCase())).map((policy) => (
              <tr key={policy._id} className="border-b dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                <td className="py-5 pr-4">
                  <div className="flex items-center gap-4">
                    <div className="bg-red-100 p-3 rounded-xl shrink-0"><DocumentTextIcon className="w-6 h-6 text-red-500" /></div>
                    <div><p className="font-semibold text-slate-800 dark:text-darktext-primary">{policy.title}</p></div>
                  </div>
                </td>
                <td className="py-5 px-3 whitespace-nowrap text-slate-600 dark:text-darktext-secondary">{new Date(policy.uploadedAt).toLocaleDateString()}</td>
                <td className="py-5 px-3 whitespace-nowrap"><span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm font-semibold">Active</span></td>
                <td className="py-5 pl-4 whitespace-nowrap">
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleViewPolicy(policy)}
                      disabled={loadingFileId === policy._id}
                      className="text-blue-600 hover:text-blue-800 disabled:opacity-50 transition"
                      aria-label={`View ${policy.title}`}
                      title="View PDF"
                    >
                      <EyeIcon className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPolicy(policy)}
                      disabled={loadingFileId === policy._id}
                      className="text-emerald-600 hover:text-emerald-800 disabled:opacity-50 transition"
                      aria-label={`Download ${policy.title}`}
                      title="Download PDF"
                    >
                      <ArrowDownTrayIcon className="w-6 h-6" />
                    </button>
                    {user.role === "admin" && (
                      <button onClick={() => setPolicyToDelete(policy)} className="text-red-600 hover:text-red-800" aria-label={`Delete ${policy.title}`}>
                        <TrashIcon className="w-6 h-6" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmModal
        isOpen={!!policyToDelete}
        title="Delete Policy"
        message={`Are you sure you want to delete "${policyToDelete?.title}"?`}
        onConfirm={handleDelete}
        onCancel={() => setPolicyToDelete(null)}
        confirmText="Delete"
      />
    </div>
  );
}
