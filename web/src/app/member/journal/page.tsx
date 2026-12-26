"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookText, Edit3, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  createMyJournalNote,
  deleteMyJournalNote,
  fetchMyJournal,
  type JournalMood,
  type MemberJournalNoteRecord,
  updateMyJournalNote,
} from "@/lib/api/member-portal";

const MOODS: Array<{ value: JournalMood; label: string; cls: string }> = [
  { value: "STRONG", label: "Strong", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  { value: "NORMAL", label: "Normal", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  { value: "TIRED", label: "Tired", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  { value: "SORE", label: "Sore", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30" },
];

export default function MemberJournalPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<MemberJournalNoteRecord | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mood, setMood] = useState<JournalMood>("STRONG");

  const { data, isLoading } = useQuery({
    queryKey: ["myJournal", search],
    queryFn: () => fetchMyJournal(search.trim() || undefined),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? updateMyJournalNote(editing.id, { title, body, mood })
        : createMyJournalNote({ title, body, mood }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["myJournal"] });
      setIsOpen(false);
      setEditing(null);
      setTitle("");
      setBody("");
      toast.success(editing ? "Note updated" : "Journal note saved");
    },
    onError: (err: Error) => toast.error(err.message || "Could not save note"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMyJournalNote(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["myJournal"] });
      toast.success("Note deleted");
    },
    onError: (err: Error) => toast.error(err.message || "Delete failed"),
  });

  const openNew = () => {
    setEditing(null);
    setTitle("");
    setBody("");
    setMood("STRONG");
    setIsOpen(true);
  };

  const openEdit = (note: MemberJournalNoteRecord) => {
    setEditing(note);
    setTitle(note.title);
    setBody(note.body);
    setMood(note.mood ?? "NORMAL");
    setIsOpen(true);
  };

  const notes = data?.data ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-black text-foreground">Training Journal</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track soreness, energy, sleep cues, and form breakthroughs.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> New Note
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search journal entries..."
          className="w-full min-h-[44px] rounded-2xl bg-card border border-border pl-10 pr-4 text-sm text-foreground focus-gold outline-none"
        />
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
        </div>
      ) : notes.length === 0 ? (
        <div className="glass-panel p-10 text-center rounded-3xl border border-border/70">
          <BookText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-bold text-foreground">No Journal Notes Yet</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Capture cues from today&apos;s session to make next week stronger.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((n) => {
            const moodMeta = MOODS.find((m) => m.value === n.mood);
            return (
              <div key={n.id} className="glass-panel p-5 rounded-2xl border border-border/80 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-base text-foreground">{n.title}</h3>
                      {moodMeta && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${moodMeta.cls}`}>
                          {moodMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono-metric text-muted-foreground mt-0.5">
                      {new Date(n.entryDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(n)}
                      aria-label={`Edit note ${n.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(n.id)}
                      aria-label={`Delete note ${n.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">{n.body}</p>
              </div>
            );
          })}
        </div>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Journal Note Editor"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-lg rounded-3xl border border-border/80 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">{editing ? "Edit Note" : "New Journal Note"}</h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close journal editor"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Note title"
                className="w-full min-h-[44px] rounded-xl bg-background border border-border px-3.5 text-sm text-foreground focus-gold outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {MOODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMood(m.value)}
                    className={`min-h-[36px] px-3 rounded-full border text-xs font-bold transition-surface ${
                      mood === m.value ? "ring-2 ring-[#DBA12C] " + m.cls : "bg-muted/30 border-border text-muted-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write training cues, how you felt, or recovery observations..."
                className="w-full rounded-xl bg-background border border-border px-3.5 py-2.5 text-sm text-foreground focus-gold outline-none resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIsOpen(false)} className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={!title.trim() || !body.trim() || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
                className="min-h-[44px] px-5 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold disabled:opacity-50"
              >
                {saveMutation.isPending ? "Saving..." : "Save Note"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
