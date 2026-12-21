/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchAnnouncements, createAnnouncement, deleteAnnouncement } from "@/lib/api/announcements";
import { useBranchScope } from "@/lib/branch-context";
import { Megaphone, Loader2, Plus, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

const announcementSchema = z.object({
  title: z.string().min(1, "Title is required").max(100),
  message: z.string().min(1, "Message is required").max(1000)
});

type AnnouncementFormValues = z.infer<typeof announcementSchema>;

export default function AnnouncementsPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [isCreating, setIsCreating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["announcements", activeBranchId],
    queryFn: fetchAnnouncements
  });

  const announcements = data?.data || [];

  const createMutation = useMutation({
    mutationFn: createAnnouncement,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["announcements"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success("Announcement posted successfully!");
      setIsCreating(false);
      reset();
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to post announcement");
    }
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAnnouncement,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["announcements"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success("Announcement deleted successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete announcement");
    }
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementSchema)
  });

  const onSubmit = (values: AnnouncementFormValues) => {
    createMutation.mutate(values);
  };

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this announcement? It will be removed from all members' notifications.")) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold mb-2">Announcements</h1>
          <p className="text-muted-foreground">Post announcements that will appear in the notification panel for all members.</p>
        </div>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-semibold active:scale-[0.98] transition-surface gold-glow-sm focus-gold touch-target"
        >
          {isCreating ? <Megaphone className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {isCreating ? "Cancel" : "New Announcement"}
        </button>
      </div>

      <AnimatePresence>
        {isCreating && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="glass-panel p-6 border border-brand-gold/30 mb-8">
              <h2 className="text-xl font-bold mb-6">Post New Announcement</h2>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 sm:space-y-6">
                <div>
                  <label className="block text-sm sm:text-base font-medium mb-2">Title</label>
                  <input
                    {...register("title")}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 sm:py-3 text-base focus-gold outline-none transition-surface"
                    placeholder="e.g., Gym Closed Tomorrow for Maintenance"
                  />
                  {errors.title && <p className="text-foreground/80 text-xs mt-1">{errors.title.message}</p>}
                </div>

                <div>
                  <label className="block text-sm sm:text-base font-medium mb-2">Message</label>
                  <textarea
                    {...register("message")}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 sm:py-3 text-base focus-gold outline-none transition-surface min-h-[140px] resize-y"
                    placeholder="Type your announcement here..."
                  />
                  {errors.message && <p className="text-foreground/80 text-xs mt-1">{errors.message.message}</p>}
                </div>

                <div className="flex flex-col sm:flex-row justify-end gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreating(false);
                      reset();
                    }}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl font-medium border border-border hover:bg-muted active:scale-[0.98] transition-surface order-2 sm:order-1 text-base focus-gold touch-target"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createMutation.isPending}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold bg-[#DBA12C] text-[#0A0A0C] hover:bg-[#F2C14E] active:scale-[0.98] transition-surface disabled:opacity-50 gold-glow-sm order-1 sm:order-2 text-base focus-gold touch-target"
                  >
                    {createMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Megaphone className="w-5 h-5" />}
                    Post Announcement
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="glass-panel overflow-hidden">
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-bold">Past Announcements</h2>
        </div>
        
        <div className="p-6">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
            </div>
          ) : announcements.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Megaphone className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No announcements posted yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((announcement: any) => (
                <div key={announcement.id} className="p-4 sm:p-6 rounded-xl border border-border bg-muted/20 relative group flex flex-col h-full w-full">
                  <div className="flex justify-between items-start mb-2 gap-4">
                    <h3 className="text-base sm:text-lg font-bold text-brand-gold break-words flex-1">{announcement.title}</h3>
                    <button 
                      onClick={() => handleDelete(announcement.id)}
                      disabled={deleteMutation.isPending}
                      className="text-muted-foreground hover:text-foreground opacity-100 sm:opacity-75 group-hover:opacity-100 transition-opacity p-2 sm:p-2.5 hover:bg-foreground/10 rounded-lg disabled:opacity-50 shrink-0 focus-gold"
                      aria-label="Delete Announcement"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                  <p className="text-sm sm:text-base text-foreground whitespace-pre-wrap flex-1 leading-relaxed">{announcement.message}</p>
                  <div className="mt-4 sm:mt-6 text-xs text-muted-foreground font-medium flex flex-wrap gap-2 sm:gap-4 border-t border-border/50 pt-3">
                    <span className="whitespace-nowrap">
                      Posted{" "}
                      {announcement.createdAt && !Number.isNaN(new Date(announcement.createdAt).getTime())
                        ? formatDistanceToNow(new Date(announcement.createdAt), { addSuffix: true })
                        : "recently"}
                    </span>
                    <span className="hidden sm:inline">•</span>
                    <span className="whitespace-nowrap">
                      By {[announcement.author?.firstName, announcement.author?.lastName].filter(Boolean).join(" ").trim() || "Staff"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
