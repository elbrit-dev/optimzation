"use client";

import { createContext, useContext } from "react";
import { ArrowLeft, X } from "lucide-react";
import { Drawer } from "@/design-system";
import { cn } from "@calendar/lib/utils";
import { asChildProps } from "@calendar/components/ui/as-child";

/* Modal — the calendar's form/list overlay (add & edit event, share, a day's
   events, the POB sheet), on the design system's base Drawer.

   Same exports and props as the Radix version it replaces, so call sites are
   unchanged. What it is now: a bottom sheet on a phone that follows the finger
   and closes on a swipe, a right-hand side drawer from 768px (the design
   system's rule: content gets a drawer, only a small confirmation gets a
   centred dialog), and the back button closes it, innermost first.

   `side` on ModalContent is accepted and ignored: the edge is the design
   system's (bottom on a phone, right on a desktop). The panel scrolls; a
   caller that pins a header and scrolls its own body passes
   `flex flex-col overflow-hidden` as before. */

const Modal = ({ children, ...props }) => (
  <Drawer.Root backName="calendar-modal" {...props}>
    {children}
  </Drawer.Root>
);

const ModalTrigger = (props) => <Drawer.Trigger {...asChildProps(props)} />;
const ModalClose = (props) => <Drawer.Close {...asChildProps(props)} />;
const ModalPortal = Drawer.Portal;

const ModalOverlay = ({ className, ...props }) => <Drawer.Backdrop className={className} {...props} />;

/* A phone shows every sheet full screen, closed by a back arrow beside its
   title (17 Dec 2026, the user: no cross on a phone); from 768px it stays the
   centred popup with its cross. A sheet that draws its own title row passes
   hideClose and puts PhoneBack / DESKTOP_ONLY in it (meeting/sheet-chrome). */
export const PHONE_FULL =
  "data-[edge=bottom]:h-dvh data-[edge=bottom]:max-h-dvh data-[edge=bottom]:max-w-none data-[edge=bottom]:rounded-none";

// the default close is on: ModalTitle leaves room for the phone's back arrow
const DefaultClose = createContext(false);

// hideClose: a sheet that can't be closed (the Planner block, 3 Dec 2026) -- the caller also ignores onOpenChange
const ModalContent = ({ side: _side, className, children, hideClose = false, ...props }) => (
  <Drawer.VirtualKeyboardProvider>
    <Drawer.Portal>
      <Drawer.Backdrop />
      <Drawer.Viewport>
        {/* Callers cap the height for the phone sheet (max-h-[90dvh]). From
            768px it is the centred popup, capped at the window less its 24px
            margins — the drawer CSS's own cap, restated because a caller's
            max-h utility would otherwise override it. It was `max-h-none`
            (left from the full-height side drawer): the popup then grew past
            the window and the add-event doctor list could not be scrolled. */}
        <Drawer.Popup {...props} className={cn("bg-white p-4 overflow-y-auto md:max-h-[calc(100dvh_-_48px)]", PHONE_FULL, className)}>
          <Drawer.Handle className="max-md:hidden" />
          <DefaultClose.Provider value={!hideClose}>{children}</DefaultClose.Provider>
          {!hideClose && (
            <Drawer.Close className="absolute left-2 top-2 flex size-11 items-center justify-center rounded-[10px] text-[#374151] transition-colors hover:bg-[#edeff3] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none md:left-auto md:right-2 md:text-current md:opacity-70 md:hover:opacity-100">
              <ArrowLeft className="size-5 md:hidden" aria-hidden />
              <X className="hidden h-4 w-4 md:block" aria-hidden />
              <span className="sr-only">Close</span>
            </Drawer.Close>
          )}
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  </Drawer.VirtualKeyboardProvider>
);

const ModalHeader = (props) => (
  <div {...props} className={cn("flex flex-col space-y-2 text-left", props.className)} />
);

const ModalFooter = (props) => (
  <div
    {...props}
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", props.className)}
  />
);

const ModalTitle = (props) => {
  const roomForBack = useContext(DefaultClose);
  return (
    <Drawer.Title
      {...props}
      className={cn("text-lg font-semibold text-foreground", props.className, roomForBack && "max-md:flex max-md:min-h-7 max-md:items-center max-md:pl-10")}
    />
  );
};

const ModalDescription = (props) => (
  <Drawer.Description {...props} className={cn("text-sm text-muted-foreground", props.className)} />
);

export {
  Modal,
  ModalPortal,
  ModalOverlay,
  ModalTrigger,
  ModalClose,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalTitle,
  ModalDescription,
};
