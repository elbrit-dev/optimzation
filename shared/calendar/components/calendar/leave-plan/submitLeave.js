import { AUTH_CONFIG, LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { mapErpLeaveToCalendar, mapFormToErpLeave } from "@calendar/components/calendar/module/leave/mappers/leave.mapper";
import { saveLeaveApplication, updateLeaveAttachment } from "@calendar/components/calendar/module/leave/services/leave.service";
import { uploadLeaveMedicalCertificate } from "@calendar/lib/file.service";
import { PROBATION_LEAVE_TYPE } from "@calendar/lib/calendar/probationLeave";
import { kindName } from "@calendar/lib/calendar/leavePlan";

/* Files the Leave sheet's request with the same documents, approvers and
   shares as the event form's leave save. Returns what went in; throws with
   ERP's own words when nothing did. */

const toDate = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const errorText = (error) =>
  error?.response?.errors?.[0]?.message || error?.message || "ERP refused the leave request.";

function formValues({ type, from, to, half, halfDayPosition, reason }) {
  return {
    leaveType: type,
    startDate: from,
    endDate: to,
    leavePeriod: half ? "Half" : "Full",
    halfDayPosition,
    description: reason,
    leave_approver: LOGGED_IN_USER.leave_approver ?? null,
    escalation_approver: LOGGED_IN_USER.escalation_approver ?? null,
  };
}

async function fileOne(values, { erpName, holidays, shareWith }) {
  const doc = mapFormToErpLeave(values, { erpName, holidayDates: holidays });
  delete doc.custom_attachement;
  // Shared after the save, in the background: a share the applicant may not
  // create must not fail the leave.
  const saved = await saveLeaveApplication(doc, {
    erpName,
    shareWithUserIds: shareWith,
    deferShareSync: true,
    skipExistingShareCheck: !erpName,
  });
  const event = mapErpLeaveToCalendar({ ...doc, name: saved.name, employee_name: LOGGED_IN_USER.name, color: "#DC2626" });
  return { name: saved.name, event: { ...event, erpName: saved.name, id: saved.name } };
}

/**
 * -> { names, events, certFailed }
 *   names: the Leave Applications filed (two or more for a split).
 *   certFailed: the leave is in, its certificate did not upload.
 */
export async function submitLeave(request, { erpName = null, holidays, shareWith }) {
  const { type, split, certificate } = request;

  // Probationary Leave over its limit: the runs it covers as Probationary
  // Leave, the rest as Leave Without Pay, each its own application.
  if (split) {
    const events = [];
    for (const part of split.parts) {
      const values = formValues({
        ...request,
        type: part.leaveType,
        from: toDate(part.from),
        to: toDate(part.to),
        half: part.halfDay,
        halfDayPosition: part.halfDay && part.halfDayDate === part.to && part.from !== part.to ? "LAST_DAY" : "FIRST_DAY",
      });
      try {
        events.push((await fileOne(values, { holidays, shareWith })).event);
      } catch (error) {
        const label = (p) => `${p.leaveType === PROBATION_LEAVE_TYPE ? kindName(PROBATION_LEAVE_TYPE) : kindName(p.leaveType)} ${p.from}${p.to !== p.from ? ` to ${p.to}` : ""}`;
        const done = split.parts.slice(0, events.length);
        const err = new Error(`${done.length ? `Sent: ${done.map(label).join(", ")}. ` : ""}Could not send ${label(part)}: ${errorText(error)}`);
        err.events = events;
        throw err;
      }
    }
    return { names: events.map((e) => e.erpName), events, certFailed: false };
  }

  let saved;
  try {
    saved = await fileOne(formValues(request), { erpName, holidays, shareWith });
  } catch (error) {
    throw new Error(errorText(error));
  }

  // From here the application exists: a certificate that fails to upload is
  // reported, but must not make the leave look unsent -- sending again would
  // file a second application.
  let certFailed = false;
  if (certificate instanceof File) {
    try {
      const uploaded = await uploadLeaveMedicalCertificate(
        { medicalAttachment: certificate },
        saved.name,
        AUTH_CONFIG.erpUrl,
        AUTH_CONFIG.authToken
      );
      if (uploaded?.fileUrl) {
        await updateLeaveAttachment(saved.name, uploaded.fileUrl);
        saved.event.medicalAttachment = uploaded.fileUrl;
      }
    } catch (error) {
      console.error(`Medical certificate upload failed for ${saved.name}`, error);
      certFailed = true;
    }
  }
  return { names: [saved.name], events: [saved.event], certFailed };
}
