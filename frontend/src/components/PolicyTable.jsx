import {
  EyeIcon,
  ArrowDownTrayIcon,
  TrashIcon,
  DocumentTextIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import ConfirmModal from "./ConfirmModal";
import toast from "react-hot-toast";
import SearchBar from "./SearchBar";
import api from "../services/api";
import { useNavigate } from "react-router-dom";

export default function PolicyTable({ refreshTrigger }) {
  const [policies, setPolicies] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [policyToDelete, setPolicyToDelete] = useState(null);
  const [previewPolicy, setPreviewPolicy] = useState(null);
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

  const fetchPolicies = useCallback(async () => {
    try {
      const response = await api.get("/api/policies");
      setPolicies(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to fetch policies");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadPolicies = async () => {
      try {
        const response = await api.get("/api/policies", { signal: controller.signal });
        setPolicies(Array.isArray(response.data) ? response.data : []);
      } catch (error) {
        if (error?.code === "ERR_CANCELED" || controller.signal.aborted) return;
        toast.error(error.response?.data?.message || "Failed to fetch policies");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };
    loadPolicies();
    return () => controller.abort();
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

  const closePreviewModal = useCallback(() => {
    setPreviewPolicy((current) => {
      if (current?.blobUrl) {
        revokeBlobUrl(current.blobUrl);
      }
      return null;
    });
  }, [revokeBlobUrl]);

  useEffect(() => {
    if (!previewPolicy) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") closePreviewModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewPolicy, closePreviewModal]);

  const handleViewPolicy = async (policy) => {
    if (loadingFileId === policy._id) return;
    setLoadingFileId(policy._id);

    try {
      const blobUrl = await fetchAuthenticatedPdfBlob(policy);
      setPreviewPolicy((previous) => {
        if (previous?.blobUrl) {
          revokeBlobUrl(previous.blobUrl);
        }
        return {
          _id: policy._id,
          title: policy.title,
          filename: policy.filename,
          blobUrl,
        };
      });
    } catch (error) {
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
            {isLoading ? (
              <tr>
                <td colSpan="4" className="py-8 text-center text-slate-500 dark:text-darktext-muted">
                  Loading policies...
                </td>
              </tr>
            ) : policies.filter(policy => policy.title.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
              <tr>
                <td colSpan="4" className="py-8 text-center text-slate-500 dark:text-darktext-muted italic">
                  No policies found.
                </td>
              </tr>
            ) : (
              policies.filter(policy => policy.title.toLowerCase().includes(searchQuery.toLowerCase())).map((policy) => (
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
              ))
            )}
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
      {previewPolicy &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm"
            onClick={closePreviewModal}
            role="dialog"
            aria-modal="true"
            aria-label={`Viewing ${previewPolicy.title}`}
          >
            <div
              className="w-full max-w-5xl h-[85vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="bg-red-100 p-2 rounded-xl shrink-0">
                    <DocumentTextIcon className="w-5 h-5 text-red-500" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-800 dark:text-darktext-primary truncate">
                      {previewPolicy.title}
                    </h3>
                    {previewPolicy.filename && (
                      <p className="text-xs text-slate-500 dark:text-darktext-muted truncate">
                        {previewPolicy.filename}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadPolicy(previewPolicy)}
                    disabled={loadingFileId === previewPolicy._id}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition"
                  >
                    <ArrowDownTrayIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={closePreviewModal}
                    className="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-darktext-muted transition"
                    aria-label="Close PDF preview"
                  >
                    <XMarkIcon className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-slate-100 dark:bg-slate-950 min-h-0">
                <iframe
                  src={previewPolicy.blobUrl}
                  title={previewPolicy.title}
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
