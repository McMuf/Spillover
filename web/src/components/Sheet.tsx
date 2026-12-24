import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

/** A panel over the page: it rises from the bottom on a phone and sits in the middle elsewhere. */
export function Sheet({ trigger, className, title, children }: { trigger: ReactNode; className: string; title: string; children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={className}>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-[20px] bg-surface p-5 md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[620px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[20px] md:p-7">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="display text-[28px] leading-tight">{title}</Dialog.Title>
            <Dialog.Close className="-mr-2 px-2 py-1 text-sm text-muted hover:text-fg">Close</Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
