/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchMemberById, updateMember } from "@/lib/api/members";
import { resolveMediaUrl } from "@/lib/api/config";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { usePlatform } from "@/utils/platform";

export function EditMemberView({ memberId }: { memberId: string }) {
  const router = useRouter();
  const id = memberId;
  const queryClient = useQueryClient();
  const { isIOS } = usePlatform();
  const [error, setError] = useState<string | null>(null);

  const { data: memberData, isLoading, isError, refetch } = useQuery({
    queryKey: ["member", id],
    queryFn: () => fetchMemberById(id),
    enabled: !!id && id !== "_",
  });

  const [formData, setFormData] = useState({
    memberId: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
    whatsappNumber: "",
    notificationsEnabled: true,
    gender: "MALE",
    heightCm: "",
    bloodGroup: "",
    address: "",
    emergencyContact: "",
    dob: "",
  });

  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    if (memberData?.data) {
      const { email, firstName, lastName, phone, memberProfile } = memberData.data;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData({
        memberId: memberProfile?.memberId || "",
        firstName: firstName || "",
        lastName: lastName || "",
        email: email || "",
        password: "",
        phone: phone || "",
        whatsappNumber: memberProfile?.whatsappNumber || "",
        notificationsEnabled: memberProfile?.notificationsEnabled ?? true,
        gender: memberProfile?.gender || "MALE",
        heightCm:
          memberProfile?.heightCm !== undefined && memberProfile?.heightCm !== null
            ? String(memberProfile.heightCm)
            : memberProfile?.height !== undefined && memberProfile?.height !== null
              ? String(memberProfile.height)
              : "",
        bloodGroup: memberProfile?.bloodGroup || "",
        address: memberProfile?.address || "",
        emergencyContact: memberProfile?.emergencyContact || "",
        dob:
          memberProfile?.dob && !isNaN(new Date(memberProfile.dob).getTime())
            ? new Date(memberProfile.dob).toISOString().split("T")[0]
            : "",
      });
      if (memberProfile?.photoUrl) {
        setPhotoPreview(resolveMediaUrl(memberProfile.photoUrl));
      }
    }
  }, [memberData]);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const mutation = useMutation({
    mutationFn: (data: any) => updateMember(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["member", id] });
      queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      toast.success("Member updated successfully!");
      router.push("/admin/members");
    },
    onError: (err: any) => {
      const msg = err.message || "Something went wrong.";
      setError(msg);
      toast.error(msg);
    },
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setPhoto(e.target.files[0]);
      setPhotoPreview(URL.createObjectURL(e.target.files[0]));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = new FormData();
    Object.entries(formData).forEach(([key, value]) => {
      if (key === "password" && !value) return;
      if (typeof value === "boolean") {
        payload.append(key, String(value));
        return;
      }
      payload.append(key, String(value));
    });
    if (photo) {
      payload.append("photo", photo);
    }
    mutation.mutate(payload);
  };

  if (!id || id === "_") {
    return <div className="text-muted-foreground p-6">No member selected.</div>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
      </div>
    );
  }

  if (isError || !memberData?.data) {
    return (
      <div className="max-w-xl mx-auto p-6 glass-panel rounded-2xl text-center space-y-4">
        <p className="text-sm font-semibold text-[color:var(--sem-danger-text)]">
          Failed to load member details. Please retry before editing to avoid overwriting saved fields.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            className="touch-target px-4 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-sm font-bold focus-gold"
          >
            Retry
          </button>
          <Link
            href="/admin/members"
            className="touch-target px-4 rounded-xl border border-border bg-secondary text-foreground text-sm font-semibold focus-gold"
          >
            Back to Members
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div className="flex items-center gap-4">
        <Link
          href="/admin/members"
          aria-label="Back to members list"
          className="touch-target rounded-xl glass-panel hover:bg-secondary transition-colors focus-gold shrink-0"
        >
          <ArrowLeft className="w-5 h-5 text-brand-gold" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-3xl font-bold">Edit Member</h1>
          <p className="text-muted-foreground">
            Update details for {memberData?.data?.firstName} {memberData?.data?.lastName}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {error && (
          <div className="p-4 bg-secondary border border-border rounded-xl text-foreground font-medium text-sm">
            {error}
          </div>
        )}

        {/* Profile Image */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-brand-gold">Profile Image</h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-full overflow-hidden bg-card/50 border border-border">
              {photoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoPreview} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground text-2xl sm:text-3xl font-bold">
                  {formData.firstName.charAt(0)}
                  {formData.lastName.charAt(0)}
                </div>
              )}
            </div>
            <div className="space-y-2 min-w-0 flex-1">
              <label className="block text-sm font-medium text-muted-foreground">Upload new photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-brand-gold file:text-primary-foreground hover:file:bg-brand-gold/90 transition-colors cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Account Details */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-brand-gold">Account Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                Member No. <span className="text-brand-gold">*</span>
              </label>
              <input
                required
                name="memberId"
                value={formData.memberId}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors font-medium"
                placeholder="e.g. 101 or LZ-1234"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                Email Address <span className="text-brand-gold">*</span>
              </label>
              <input
                required
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                First Name <span className="text-brand-gold">*</span>
              </label>
              <input
                required
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                Last Name <span className="text-brand-gold">*</span>
              </label>
              <input
                required
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label className="text-sm font-medium text-muted-foreground">
                New Password (leave blank to keep current)
              </label>
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
                placeholder="••••••••"
              />
            </div>
          </div>
        </div>

        {/* Personal Details */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-brand-gold">Personal Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Phone Number</label>
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">WhatsApp Number (E.164)</label>
              <input
                type="tel"
                name="whatsappNumber"
                placeholder="+919876543210"
                value={formData.whatsappNumber}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 font-mono-metric text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Gender</label>
              <div className="relative">
                <select
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold transition-colors appearance-none"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Date of Birth</label>
              <div className="relative">
                <input
                  type="date"
                  name="dob"
                  value={formData.dob}
                  onChange={handleChange}
                  className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
                />
                {isIOS && !formData.dob && (
                  <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground">
                    dd-mm-yyyy
                  </span>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Blood Group</label>
              <input
                name="bloodGroup"
                placeholder="e.g. O+"
                value={formData.bloodGroup}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Height (cm, optional)</label>
              <input
                type="number"
                step="0.1"
                min="50"
                max="280"
                name="heightCm"
                placeholder="e.g. 176"
                value={formData.heightCm}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 font-mono-metric text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Emergency Contact</label>
              <input
                name="emergencyContact"
                value={formData.emergencyContact}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label className="text-sm font-medium text-muted-foreground">Address</label>
              <textarea
                name="address"
                rows={3}
                value={formData.address}
                onChange={handleChange}
                className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold transition-colors resize-none"
              ></textarea>
            </div>
            <label
              htmlFor="edit-notifications-enabled"
              className="sm:col-span-2 flex items-center justify-between gap-4 p-4 rounded-xl bg-secondary/40 border border-border cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Automated Expiry Reminders</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Opt-in preference for automated WhatsApp & Email membership renewal alerts.
                </p>
              </div>
              <input
                id="edit-notifications-enabled"
                type="checkbox"
                checked={formData.notificationsEnabled}
                onChange={(e) => setFormData((prev) => ({ ...prev, notificationsEnabled: e.target.checked }))}
                aria-label="Enable automated WhatsApp and Email expiry reminders"
                className="w-5 h-5 shrink-0 accent-[#DBA12C] cursor-pointer rounded focus-gold"
              />
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-4">
          <Link
            href="/admin/members"
            className="touch-target px-6 rounded-xl font-medium text-foreground hover:bg-secondary border border-border transition-colors focus-gold"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="touch-target gap-2 px-8 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm focus-gold disabled:opacity-50"
          >
            {mutation.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-5 h-5" aria-hidden="true" />
            )}
            {mutation.isPending ? "Updating..." : "Update Member"}
          </button>
        </div>
      </form>
    </div>
  );
}
