import { useRef, type RefObject } from "react";
import { useBlocker } from "@tanstack/react-router";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface UnsavedChangesGuardProps {
  /** Whether the form currently has unsaved changes. */
  when: boolean;
  /** Optional ref set to `true` immediately before programmatic navigation after save/delete. */
  bypassRef?: RefObject<boolean>;
  title?: string;
  description?: string;
  stayLabel?: string;
  leaveLabel?: string;
}

/**
 * Prompts users before leaving a page with unsaved edits.
 * - Handles in-app navigation (links, Back/Forward) with a theme-aware AlertDialog.
 * - Handles tab close / refresh / external navigation via native `beforeunload`.
 */
export function UnsavedChangesGuard({
  when,
  bypassRef,
  title = "Leave without saving?",
  description = "You have unsaved changes. If you leave this page now, your edits will be lost.",
  stayLabel = "Keep editing",
  leaveLabel = "Leave without saving",
}: UnsavedChangesGuardProps) {
  const dirtyRef = useRef(when);
  dirtyRef.current = when;

  const shouldBlock = () => dirtyRef.current && !(bypassRef?.current ?? false);

  const blocker = useBlocker({
    shouldBlockFn: shouldBlock,
    enableBeforeUnload: shouldBlock,
    withResolver: true,
  });

  const isOpen = blocker.status === "blocked";

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && blocker.status === "blocked") {
          blocker.reset();
        }
      }}
    >
      <AlertDialogContent className="rounded-2xl border border-border bg-card/95 backdrop-blur-md shadow-panel sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-serif text-2xl font-normal italic text-paper">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-muted-foreground">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 gap-2 sm:gap-2">
          <AlertDialogCancel
            onClick={() => {
              if (blocker.status === "blocked") blocker.reset();
            }}
          >
            {stayLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (blocker.status === "blocked") blocker.proceed();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {leaveLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
