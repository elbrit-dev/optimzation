import { zodResolver } from "@hookform/resolvers/zod";
import { addMinutes, differenceInCalendarDays, endOfDay, format, parseISO, startOfDay } from "date-fns";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AUTH_CONFIG, LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { doctorVisitBlockReason, isEmployeeOnApprovedLeave } from "@calendar/lib/calendar/leaveDay";
import { buildEventDefaultValues, getAvailableTags, OTHER_WORK_TYPES, OTHER_WORK_TYPES_WITH_DETAILS, TAG_IDS } from "@calendar/components/calendar/constants";
import { mapFormToErpEvent } from "@calendar/components/calendar/module/event/mappers/event-to-erp";
import {
	fetchAllCustomers,
	fetchCustomersByTerritory,
	fetchGoogleCalendarStatus,
	findExistingEventByNaturalKey,
	saveDocToQuotation,
	saveEvent,
} from "@calendar/components/calendar/module/event/services/event.service";
import { useWatch } from "react-hook-form";
import { LeaveTypeCards } from "@calendar/components/calendar/leave/LeaveTypeCards";
import { Form, FormControl, FormField, } from "@calendar/components/ui/form";
import { Input } from "@calendar/components/ui/input";
import { Modal, ModalContent, ModalHeader, ModalTitle, ModalTrigger, } from "@calendar/components/ui/responsive-modal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, } from "@calendar/components/ui/select";
import { RHFFieldWrapper, RHFComboboxField, RHFDateTimeField, InlineCheckboxField, FormFooter, RHFHQCardSelector, } from "@calendar/components/calendar/form-fields";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { RHFDoctorCardSelector } from "@calendar/components/RHFDoctorCardSelector";
import { isEditableElement, useDisclosure, useSubmissionRouter } from "@calendar/components/calendar/hooks";
import { eventSchema } from "@calendar/components/calendar/schemas";
import { TAG_FORM_CONFIG } from "@calendar/lib/calendar/form-config";
import { loadParticipantOptionsByTag } from "@calendar/lib/participants";
import { TimePicker } from "@calendar/components/ui/TimePicker";
import { enrichTodoOwner, mapErpTodoToCalendar, mapFormToErpTodo } from "@calendar/components/calendar/module/todo/mappers/todo.mapper";
import { calculateTotalLeaveDays, mapErpLeaveToCalendar, mapFormToErpLeave } from "@calendar/components/calendar/module/leave/mappers/leave.mapper";
import { useEmployeeResolvers } from "@calendar/lib/employeeResolver";
import {
	fetchDoctorsByRoles,
	fetchItemsByDepartment,
	searchDoctors,
	searchEmployees,
} from "@calendar/components/calendar/module/event/services/master-data.service";
import { buildParticipantsWithDetails, getAvailableItems, getLocationPermissionState, normalizeMeetingTimes, normalizeNonMeetingDates, resolveLatLong, showFirstFormErrorAsToast, syncPobItemRates, updatePobRow } from "@calendar/lib/helper";
import { Button } from "@calendar/components/ui/button";
import { isBackdatedVisit, isVisitDay } from "@calendar/lib/calendar/visit";
import { BACKDATE_TYPES, isBackdateOpen, useBackdateWindows } from "@calendar/lib/calendar/backdate";
import { useAllHqs } from "@calendar/lib/calendar/allHqs";
import { CircleAlert, ClipboardList, GraduationCap, MapPin, Mic, Pill, Tent, Users, Video } from "lucide-react";

// The forms whose date picker can open a past day from a backdate window.
const BACKDATE_TYPE_BY_TAG = {
	[TAG_IDS.DOCTOR_VISIT_PLAN]: BACKDATE_TYPES.DR_VISIT,
	[TAG_IDS.LEAVE]: BACKDATE_TYPES.LEAVE,
	[TAG_IDS.OTHER]: BACKDATE_TYPES.OTHER_WORK,
};

// A NEW event on a past day only goes in on a day a backdate window opens for
// its own type. The date picker enforces this per type, but the date stays put
// when the type chip is switched (an Other Work day picked, then DR Tour Plan),
// so it is checked again on the type switch and on save. Travel Requests are
// not calendar events and keep their own date rules.
function pastDayRefusal(tag, startDate, now = new Date()) {
	if (!startDate || tag === TAG_IDS.TRAVEL_REQUEST) return null;
	const day = new Date(startDate);
	if (Number.isNaN(day.getTime()) || startOfDay(day) >= startOfDay(now)) return null;
	const type = BACKDATE_TYPE_BY_TAG[tag];
	if (type && isBackdateOpen(day, now, type)) return null;
	return type
		? `${format(day, "d MMM")} is not open for ${type} entry. Pick today or a later date.`
		: "Pick today or a later date.";
}

const OTHER_WORK_TYPE_ICONS = {
	"Admin Day": ClipboardList,
	"Chemist Day": Pill,
	Conference: Mic,
	Meeting: Users,
	Camp: Tent,
	Training: GraduationCap,
};
import { resolveDisplayValueFromEvent } from "@calendar/lib/calendar/resolveDisplay";
import { composeDoctorVisitTitle, createTeamNameResolver } from "@calendar/lib/calendar/doctor-visit-title";
import Tiptap from "@calendar/components/calendar/module/todo/components/TodoWysiwyg";
import { mapDoctorVisitToQuotation } from "@calendar/components/calendar/module/event/mappers/quotation-to-erp";
import { calculateDistanceKm, findOverlappingHqEvent, getDisabledHqDates } from "@calendar/components/calendar/helpers";
import { useDoctorResolvers } from "@calendar/lib/doctorResolver";
import { nearestPlace, toPoint } from "@calendar/lib/calendar/doctorPlaces";
import { ERP_EVENT_FIELDS } from "@calendar/components/calendar/module/event/graphql/field-config";
import { fetchDoctorPlaces } from "@calendar/components/calendar/module/event/services/doctor-places.service";
import { DoctorNotesSection } from "../module/event/components/DoctorNotesSection";
import TodoComments from "@calendar/components/calendar/module/todo/components/TodoCommentsSection";
import { ErrorBoundary } from "@calendar/components/ui/error-boundary";
import { Textarea } from "@calendar/components/ui/textarea";
import {
	fetchEmployeeHolidays,
	fetchEmployeeLeaveBalance,
	fetchProbationLeaveContext,
	saveLeaveApplication,
	updateLeaveAttachment,
} from "@calendar/components/calendar/module/leave/services/leave.service";
import {
	LOP_LEAVE_TYPE,
	PROBATION_LEAVE_LABEL,
	PROBATION_LEAVE_TYPE,
	availableInMonth,
	monthKey,
	splitProbationLeave,
	takenByMonth,
	ymd,
} from "@calendar/lib/calendar/probationLeave";
import { resolveLoggedInRoleId, resolveOwnHqOptions, resolveSeatHqs, resolveSuperiorShareUserIds, resolveSuperiorShareUserIdsAboveSm, resolveSuperiorShareUserIdsUpTo } from "@calendar/lib/employeeHeirachy";
import { resolvePobDepartments } from "@calendar/lib/calendar/pobDepartments";
import { saveDocToErp } from "@calendar/components/calendar/module/todo/services/todo.service";
import { uploadFileToDoc, uploadLeaveMedicalCertificate } from "@calendar/lib/file.service";
import {
	EMPTY_POB_FILE_CHANGES,
	describeFailedPobFiles,
	savePobFiles,
} from "@calendar/components/calendar/module/event/services/pob-files.service";
import { PobAttachments } from "@calendar/components/calendar/module/event/components/event-details/PobAttachments";
import {
	TRAVEL_MODE_OPTIONS,
	TRAVEL_MODES,
	canUseTravelRequest,
	isTravelApprovalTodo,
	isTravelAttachmentRequired,
	resolveTravelRequester,
	travelRequestNameFromTodo,
} from "@calendar/components/calendar/module/travel-request/helpers/travel-request.helper";
import {
	buildItineraryRow,
	mapErpTravelRequestToCalendar,
	mapFormToErpTravelRequest,
	mapTaskAssignmentToApprover,
	mapTravelRequestToTask,
} from "@calendar/components/calendar/module/travel-request/mappers/travel-request.mapper";
import {
	approveTravelRequest,
	fetchTravelApprovers,
	findProcurementTaskName,
	findTodosFor,
	resolveProcurementProject,
	saveApprovalTodo,
	saveProcurementTask,
	saveTravelRequest,
} from "@calendar/components/calendar/module/travel-request/services/travel-request.service";
import { fetchDocSharesByDocument } from "@calendar/components/calendar/module/event/services/docshare.service";
import { cn } from "@calendar/lib/utils";
import { isHeadOfficeRole } from "@calendar/lib/calendar/leavePlan";
import LeaveHost from "@calendar/components/calendar/leave-plan/LeaveHost";
import OtherWorkHost from "@calendar/components/calendar/other-work/OtherWorkHost";

// Half Day leave is for head-office teams only (lib/calendar/leavePlan).

const NO_DOCTOR_PLACES = { clinics: [], own: null };

export function AddEditEventDialog({
	children,
	event,
	defaultTag,
	forceValues,
	startDate: initialStartDate,
}) {
	const { isOpen, onClose, onOpen } = useDisclosure();
	// A NEW leave is asked for in the Leave sheet (leave-plan/LeaveSheet): the
	// day it opens on, or null. Editing a leave stays in this form.
	const [leaveSheetDay, setLeaveSheetDay] = useState(null);
	const [otherSheetDay, setOtherSheetDay] = useState(null);
	// Fresh backdate windows each time the form opens (see backdate.js).
	const backdateVersion = useBackdateWindows(isOpen);
	const { employeeOptions,
		allEmployeeOptions,
		doctorOptions, events, allEvents,
		hqTerritoryOptions,
		setEmployeeOptions, territoryDoctors, setTerritoryDoctors,
		setDoctorOptions, customerOptions, setCustomerOptions, selectedDate, allowedEmployeeIds,
		setHqTerritoryOptions, users, elbritRoleEdges, enabledTagIds, enableGoogleCalendarSync: calendarSyncEnabled,
		addEvent, updateEvent, teamDataReady, ensureTeamData, tagRoleLoading } = useCalendar();
	// Only the event types this deployment enables can be created here, and a new
	// event must start on one of them.
	const availableTags = useMemo(
		() =>
			getAvailableTags(enabledTagIds).filter(
				(tag) =>
					tag.id !== TAG_IDS.TRAVEL_REQUEST ||
					canUseTravelRequest(
						resolveTravelRequester(users, LOGGED_IN_USER),
						elbritRoleEdges
					)
			),
		[enabledTagIds, users, elbritRoleEdges]
	);
	// A new event opens on the first type this form still asks for: a new leave
	// and new Other Work have their own sheets (leave-plan, other-work), so
	// those are the form's last resort.
	const firstFormTag = availableTags.find((tag) => tag.id !== TAG_IDS.LEAVE && tag.id !== TAG_IDS.OTHER) ?? availableTags[0];
	const isEditing = !!event;
	const [leaveBalance, setLeaveBalance] = useState(null);
	const [leaveLoading, setLeaveLoading] = useState(false);
	// Probationary Leave (lib/calendar/probationLeave): null until read.
	const [probation, setProbation] = useState(null);
	const [holidayDates, setHolidayDates] = useState(null);
	const employeeResolvers = useEmployeeResolvers(allEmployeeOptions);
	const { getEmployeeIdByEmail } = useEmployeeResolvers(allEmployeeOptions);
	const doctorResolvers = useDoctorResolvers(doctorOptions);
	const [itemOptions, setItemOptions] = useState([]);
	const [isResolvingLocation, setIsResolvingLocation] = useState(false);
	const [locationAccuracyM, setLocationAccuracyM] = useState(null);
	const locationAbortRef = useRef(null);
	// Location tries since the form opened; labels the Sentry report.
	const locationAttemptRef = useRef(0);
	const [distanceKm, setDistanceKm] = useState(null);
	// The doctor's mapped clinics / hospitals and the Lead's own point, read
	// fresh from ERP; null while they are being read.
	const [doctorPlaces, setDoctorPlaces] = useState(NO_DOCTOR_PLACES);
	// The doctor's location the visit is being measured to; Update saves it on
	// the Event. Only a mapped clinic / hospital has a name, and is shown.
	const [measuredPlace, setMeasuredPlace] = useState(null);
	const endDateTouchedRef = useRef(false); // existing
	const pobRowsEndRef = useRef(null);
	// Files picked or removed on the POB; written after the Quotation is saved.
	const [pobFileChanges, setPobFileChanges] = useState(EMPTY_POB_FILE_CHANGES);
	const [showReason, setShowReason] = useState(false);
	const [googleCalendarEnabled, setGoogleCalendarEnabled] = useState(false);
	const [meetingMode, setMeetingMode] = useState("physical");
	const [employeeSearchLoading, setEmployeeSearchLoading] = useState(false);
	const [doctorSearchLoading, setDoctorSearchLoading] = useState(false);
	const lastEmployeeSearchRef = useRef("");
	const lastDoctorSearchRef = useRef("");
	// A new event starts on the day it was opened for, not today. The tag guards
	// below check that day's HQ plan on the very first render after opening; if
	// the form still held today, a DR Tour Plan / Other Work / HQ Tour Plan picked
	// for another day was judged against today's plan and pushed onto Leave
	// before the date reset caught up.
	const eventDefaults = buildEventDefaultValues({
		event,
		defaultTag: defaultTag ?? firstFormTag?.id,
	});
	let openDate = event ? null : initialStartDate ?? (selectedDate ? new Date(selectedDate) : null);
	// A past slot (week / day view) or a past selected day (header Add Event)
	// opens the form on today instead, unless a backdate window opens that day.
	if (openDate && pastDayRefusal(eventDefaults.tags, openDate)) {
		const now = new Date();
		openDate = new Date(openDate);
		openDate.setFullYear(now.getFullYear(), now.getMonth(), now.getDate());
	}
	if (openDate) {
		eventDefaults.startDate = openDate;
		eventDefaults.endDate = addMinutes(openDate, 60);
	}
	const form = useForm({
		resolver: zodResolver(eventSchema),
		mode: "onChange",
		defaultValues: eventDefaults,
	});

	const startDate = useWatch({ control: form.control, name: "startDate" });
	const endDate = useWatch({ control: form.control, name: "endDate" });
	const allDay = useWatch({ control: form.control, name: "allDay" });
	const leaveType = useWatch({ control: form.control, name: "leaveType", });
	const leavePeriod = useWatch({ control: form.control, name: "leavePeriod", });
	const halfDayPosition = useWatch({ control: form.control, name: "halfDayPosition" });
	const medicalAttachment = useWatch({ control: form.control, name: "medicalAttachment" });
	const otherType = useWatch({ control: form.control, name: "otherType" });
	const title = useWatch({ control: form.control, name: "title" });
	const { doctor, employees, hqTerritory, tags: selectedTag, attending, enableGoogleMeet, forceVisit: isForceVisitSelected } = useWatch({ control: form.control });
	// Conference/Meeting under Other Work take a title + description; Admin Day
	// and Chemist Day are just the type on a date.
	const otherWorkNeedsDetails =
		selectedTag === TAG_IDS.OTHER &&
		OTHER_WORK_TYPES_WITH_DETAILS.includes(otherType);
	const pobGiven = useWatch({ control: form.control, name: "pob_given", });
	const travelMode = useWatch({ control: form.control, name: "travelMode" });
	const customer = useWatch({ control: form.control, name: "customer", });
	const pobItems = useWatch({ control: form.control, name: "fsl_doctor_item" });
	const currentLatitude = useWatch({ control: form.control, name: "custom_latitude" });
	const currentLongitude = useWatch({ control: form.control, name: "custom_longitude" });
	const initialStartDateTs = initialStartDate
		? initialStartDate.getTime()
		: null;
	// POB can be captured or corrected long after the call, so this form gets
	// reopened on visits that are already marked. Everything below that is tied
	// to *where and when the visit happened* must then be left exactly as it was
	// recorded: re-measuring from wherever the user is now would turn a normal
	// visit into a force visit (and demand a reason before POB could be saved).
	const isVisitAlreadyRecorded = useMemo(() => {
		if (!isEditing) return false;

		return Boolean(
			event?.participants?.some(
				(participant) =>
					participant?.type === "Employee" &&
					String(participant?.id) === String(LOGGED_IN_USER.id) &&
					participant?.custom_visit_time
			)
		);
	}, [event?.participants, isEditing]);
	const selectedDateTs = selectedDate
		? new Date(selectedDate).getTime()
		: null;
	useEffect(() => {
		syncPobItemRates(form, pobItems, itemOptions);
	}, [pobItems, itemOptions]);

	const tagConfig = TAG_FORM_CONFIG[selectedTag] ?? TAG_FORM_CONFIG.DEFAULT;
	const shouldShowTags =
		!isEditing || tagConfig.ui?.lockTagOnEdit !== true;

	const isMulti = tagConfig?.employee?.multiselect === true;
	const isFieldVisible = (field) => {
		if (tagConfig.show) return tagConfig.show.includes(field);
		if (tagConfig.hide) return !tagConfig.hide.includes(field);
		return true;
	};
	useEffect(() => {
		if (!isOpen || selectedTag !== TAG_IDS.MEETING) return;

		const nextMode = isEditing
			? event?.enableGoogleMeet
				? "virtual"
				: "physical"
			: form.getValues("enableGoogleMeet")
				? "virtual"
				: "physical";

		setMeetingMode(nextMode);
	}, [event?.enableGoogleMeet, form, isEditing, isOpen, selectedTag]);
	useEffect(() => {
		if (selectedTag !== TAG_IDS.MEETING) return;
		if (calendarSyncEnabled) return;
		if (!enableGoogleMeet) return;

		form.setValue("enableGoogleMeet", false, {
			shouldDirty: false,
			shouldValidate: false,
		});
	}, [calendarSyncEnabled, enableGoogleMeet, form, selectedTag]);

	useEffect(() => {
		if (selectedTag !== TAG_IDS.MEETING) return;
		if (!allDay || !enableGoogleMeet) return;

		form.setValue("enableGoogleMeet", false, {
			shouldDirty: true,
			shouldValidate: true,
		});
		toast.error("All-day meetings cannot have Google Meet enabled.");
	}, [allDay, enableGoogleMeet, form, selectedTag]);
	const visitDoctorId = Array.isArray(event?.doctor)
		? event.doctor[0]
		: event?.doctor;
	const needsDoctorPlaces =
		isOpen &&
		isEditing &&
		selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
		!isVisitAlreadyRecorded &&
		Boolean(visitDoctorId) &&
		isVisitDay(event?.startDate) &&
		!isBackdatedVisit(event?.startDate);
	useEffect(() => {
		if (!needsDoctorPlaces) {
			setDoctorPlaces(NO_DOCTOR_PLACES);
			return;
		}
		let stale = false;
		setDoctorPlaces(null);
		fetchDoctorPlaces(visitDoctorId).then((places) => {
			if (!stale) setDoctorPlaces(places);
		});
		return () => {
			stale = true;
		};
	}, [needsDoctorPlaces, visitDoctorId]);
	useEffect(() => {
		setMeasuredPlace(null);
		if (!isEditing) return;
		// Distance and force-visit belong to the moment the visit was marked.
		// Leave the recorded values alone on a later POB edit.
		if (isVisitAlreadyRecorded) return;
		// A backdated visit (a past day ERP opened) has no 500 m check: it is
		// never a force visit.
		if (isBackdatedVisit(event?.startDate)) {
			setDistanceKm(null);
			setShowReason(false);
			form.setValue("forceVisit", false, { shouldValidate: true });
			return;
		}
		const doctorId = Array.isArray(event?.doctor)
			? event.doctor[0]
			: event?.doctor;
		if (!doctorId) return;

		// Not judged until the doctor's addresses are in: measured to the wrong
		// point first, a normal visit would be called a force visit.
		const visitPoint = toPoint(currentLatitude, currentLongitude);
		if (!visitPoint || doctorPlaces === null) {
			setDistanceKm(null);
			setShowReason(false);
			return;
		}

		// Mapped clinics / hospitals first; the Lead's own point only when there
		// are none. Not the Event's point: that is a copy from the planning day.
		const doctorPoint =
			nearestPlace(doctorPlaces.clinics, visitPoint) ?? doctorPlaces.own;

		if (!doctorPoint) {
			setDistanceKm(null);
			setShowReason(false);
			return;
		}
		setMeasuredPlace(doctorPoint);

		const dist = calculateDistanceKm(
			doctorPoint.lat,
			doctorPoint.lng,
			visitPoint.lat,
			visitPoint.lng
		);

		setDistanceKm(dist);
		form.setValue("distanceKm", dist, {
			shouldDirty: true,
			shouldValidate: false,
		});

		// 🔴 FORCE VISIT when outside 500m
		const isForceVisit = dist > 0.5;

		form.setValue("forceVisit", isForceVisit, {
			shouldDirty: true,
			shouldValidate: true,
		});

		setShowReason(isForceVisit);

		if (isForceVisit) {
			toast.warning(
				"Employee location is outside 500 meters from doctor. Force Visit reason required."
			);
		}

	}, [currentLatitude, currentLongitude, event?.doctor, doctorPlaces, isEditing, isVisitAlreadyRecorded, backdateVersion]);
	const hasValidLocation =
		Number(currentLatitude) !== 0 &&
		Number(currentLongitude) !== 0 &&
		currentLatitude != null &&
		currentLongitude != null;

	// Stays up while capturing so the footer shows "Capturing..." instead of
	// leaving only Cancel for up to the 45 s a GPS fix can take.
	const shouldShowRequestLocation =
		selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
		!hasValidLocation;
	const getFieldLabel = (field, fallback) => {
		return tagConfig.labels?.[field] ?? fallback;
	};
	const reset = fields =>
		Object.entries(fields).forEach(([name, defaultValue]) =>
			form.resetField(name, { defaultValue })
		);

	const resetFieldsOnTagChange = () => {
		endDateTouchedRef.current = false;
		reset({
			employees: undefined, doctor: isDoctorMulti ? [] : undefined,
			status: "Open", priority: "Medium", title: "",
			enableGoogleMeet: false,
		});
		// ❌ HQ is REQUIRED for this tag — never reset it
		if (selectedTag !== TAG_IDS.HQ_TOUR_PLAN) {
			reset({ hqTerritory: "", });
		}

		if (selectedTag !== TAG_IDS.LEAVE) {
			reset({
				leaveType: undefined,
				leavePeriod: "Full",
				medicalAttachment: undefined,
			});
		}
	};

	useEffect(() => {
		if (!isOpen) return;
		if (!isEditing) return;
		if (!forceValues) return;

		Object.entries(forceValues).forEach(([key, value]) => {
			form.setValue(key, value, {
				shouldDirty: false,
				shouldValidate: false,
			});
		});
	}, [isOpen, isEditing, forceValues]);

	const leaveDays = useMemo(() => {
		if (selectedTag !== TAG_IDS.LEAVE) return 0;
		if (!startDate || !endDate) return 0;

		return calculateTotalLeaveDays(
			startDate,
			endDate,
			leavePeriod === "Half"
		);
	}, [selectedTag, startDate, endDate, leavePeriod]);
	const selectedLeaveBalance = useMemo(() => {
		if (!leaveType) return null;
		return leaveBalance?.[leaveType] ?? null;
	}, [leaveBalance, leaveType]);
	const isLeaveWithoutPaySelected =
		selectedLeaveBalance?.isLeaveWithoutPay === true;
	// ON PROBATION: only Probationary Leave and LOP; this month's limit (1 a
	// month, unused carries, never above 2) and, over it, the split into
	// Probationary Leave + LOP that the save will file.
	const onProbation = probation?.onProbation === true;
	// What counts as taken, less the leave being edited: approved leave always;
	// a PENDING one only for its days in the current month or later. Once its
	// month is over and it is still waiting, it no longer holds those days, so it
	// does not eat into what carries forward (asked 2026-11-11).
	const probationTaken = useMemo(() => {
		const now = new Date();
		const monthStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
		return (probation?.approved ?? [])
			.filter((l) => !event?.erpName || l.name !== event.erpName)
			.map((l) => {
				if (!l.pending || String(l.from) >= monthStart) return l;
				if (String(l.to) < monthStart) return null;
				// Spans into this month: only this month's part still counts.
				const halfIn = l.halfDay && String(l.halfDayDate ?? "") >= monthStart;
				return { ...l, from: monthStart, halfDay: halfIn, halfDayDate: halfIn ? l.halfDayDate : null };
			})
			.filter(Boolean);
	}, [probation, event?.erpName]);
	const leaveTypesOffered = onProbation ? [PROBATION_LEAVE_TYPE, LOP_LEAVE_TYPE] : undefined;
	const probationMonthAvailable = useMemo(() => {
		if (!onProbation) return null;
		const month = monthKey(startDate instanceof Date && !isNaN(startDate) ? startDate : new Date());
		const fromLimit = availableInMonth(probation.joiningDate, month, takenByMonth(probationTaken, holidayDates));
		const fromErp = leaveBalance?.[PROBATION_LEAVE_TYPE]?.available;
		return fromErp == null ? fromLimit : Math.max(0, Math.min(fromLimit, Number(fromErp) || 0));
	}, [onProbation, probation, probationTaken, startDate, holidayDates, leaveBalance]);
	const probationSplit = useMemo(() => {
		if (!onProbation || selectedTag !== TAG_IDS.LEAVE || leaveType !== PROBATION_LEAVE_TYPE) return null;
		if (!(startDate instanceof Date) || !(endDate instanceof Date) || isNaN(startDate) || isNaN(endDate)) return null;
		const isHalf = leavePeriod === "Half";
		const from = ymd(startDate), to = ymd(endDate);
		return splitProbationLeave(
			{ from, to, halfDay: isHalf, halfDayDate: isHalf ? (halfDayPosition === "LAST_DAY" ? to : from) : null },
			{
				joiningDate: probation.joiningDate,
				approvedLeaves: probationTaken,
				holidays: holidayDates,
				erpAvailable: leaveBalance?.[PROBATION_LEAVE_TYPE]?.available ?? null,
			}
		);
	}, [onProbation, probation, probationTaken, selectedTag, leaveType, startDate, endDate, leavePeriod, halfDayPosition, holidayDates, leaveBalance]);
	// The cards: Probationary Leave shows what is open in the leave's month.
	const leaveCardBalance = useMemo(() => {
		if (!onProbation || !leaveBalance) return leaveBalance;
		const base = leaveBalance[PROBATION_LEAVE_TYPE] ?? { allocated: 0, used: 0, pending: 0, isLeaveWithoutPay: false };
		return { ...leaveBalance, [PROBATION_LEAVE_TYPE]: { ...base, available: probationMonthAvailable ?? 0 } };
	}, [onProbation, leaveBalance, probationMonthAvailable]);
	const leaveCardDisplay = useMemo(
		() => ({ [PROBATION_LEAVE_TYPE]: { label: PROBATION_LEAVE_LABEL, sub: " this month" } }),
		[]
	);
	// A probation employee's form never sits on a type they cannot use; a
	// confirmed employee's never on Probationary Leave.
	useEffect(() => {
		// A saved leave keeps its type when it is edited.
		if (!isOpen || selectedTag !== TAG_IDS.LEAVE || !probation || isEditing) return;
		if (onProbation && ![PROBATION_LEAVE_TYPE, LOP_LEAVE_TYPE].includes(leaveType)) {
			form.setValue("leaveType", probationMonthAvailable > 0 ? PROBATION_LEAVE_TYPE : LOP_LEAVE_TYPE, { shouldDirty: false, shouldValidate: true });
		} else if (!onProbation && leaveType === PROBATION_LEAVE_TYPE) {
			form.setValue("leaveType", "Casual Leave", { shouldDirty: false, shouldValidate: true });
		}
	}, [isOpen, selectedTag, probation, onProbation, leaveType, probationMonthAvailable, isEditing, form]);
	const hasInsufficientLeaveBalance =
		selectedTag === TAG_IDS.LEAVE &&
		// Probationary Leave over its limit is split, never refused.
		leaveType !== PROBATION_LEAVE_TYPE &&
		!isLeaveWithoutPaySelected &&
		Boolean(selectedLeaveBalance) &&
		leaveDays > 0 &&
		Number(selectedLeaveBalance.available ?? 0) < leaveDays;
	// POB used to freeze the moment it was captured, locking out even the person
	// who entered it. It is commercial data that often lands after the call — the
	// doctor confirms the order later, a quantity was mistyped — so it stays
	// editable, and the mapper updates the existing quotation rather than raising
	// a second one (see `existingName` in mapDoctorVisitToQuotation).
	const doctorDetails = useMemo(() => {
		const doctorId = Array.isArray(event?.doctor)
			? event.doctor[0]
			: event?.doctor;
		if (!doctorId) return null;

		return {
			doctorId,
			doctorNotes:
				doctorResolvers.getDoctorFieldById(
					doctorId,
					"notes"
				) ?? [],
		};
	}, [event?.doctor, doctorResolvers]);
	const mergeOptionsByValue = (currentOptions, nextOptions) => {
		const optionMap = new Map();

		[...(currentOptions ?? []), ...(nextOptions ?? [])].forEach((option) => {
			if (option?.value) {
				optionMap.set(option.value, option);
			}
		});

		return Array.from(optionMap.values());
	};
	const ensureDoctorOptionsAvailable = (doctorValue) => {
		if (!doctorValue) return;

		const normalizedDoctors = Array.isArray(doctorValue)
			? doctorValue
			: [doctorValue];
		const doctorRecords = normalizedDoctors
			.map((doctor) => {
				if (typeof doctor === "object" && doctor?.value) {
					return doctor;
				}

				return doctorOptions.find(
					(option) => option.value === doctor
				);
			})
			.filter(Boolean);

		if (!doctorRecords.length) return;

		setDoctorOptions((currentOptions) =>
			mergeOptionsByValue(currentOptions, doctorRecords)
		);
	};
	const handleEmployeeSearch = useCallback(async (search) => {
		const normalizedSearch = search?.trim() ?? "";
		if (normalizedSearch.length < 2) {
			lastEmployeeSearchRef.current = "";
			return;
		}
		if (lastEmployeeSearchRef.current === normalizedSearch) return;
		lastEmployeeSearchRef.current = normalizedSearch;

		setEmployeeSearchLoading(true);
		try {
			const results = await searchEmployees(normalizedSearch);
			setEmployeeOptions((currentOptions) =>
				mergeOptionsByValue(currentOptions, results)
			);
		} finally {
			setEmployeeSearchLoading(false);
		}
	}, [setEmployeeOptions]);
	const handleDoctorSearch = useCallback(async (search) => {
		const normalizedSearch = search?.trim() ?? "";
		if (normalizedSearch.length < 2) {
			lastDoctorSearchRef.current = "";
			return;
		}
		if (lastDoctorSearchRef.current === normalizedSearch) return;
		lastDoctorSearchRef.current = normalizedSearch;

		setDoctorSearchLoading(true);
		try {
			const results = await searchDoctors({
				search: normalizedSearch,
				territory: hqTerritory,
			});
			setDoctorOptions((currentOptions) =>
				mergeOptionsByValue(currentOptions, results)
			);
		} finally {
			setDoctorSearchLoading(false);
		}
	}, [hqTerritory, setDoctorOptions]);
	const currentUserRoleId = useMemo(() => {
		if (LOGGED_IN_USER.roleId) {
			return LOGGED_IN_USER.roleId;
		}

		return (
			users.find((user) => user.id === LOGGED_IN_USER.id)?.roleId ??
			users.find(
				(user) =>
					user.email &&
					LOGGED_IN_USER.email &&
					user.email.toLowerCase() === LOGGED_IN_USER.email.toLowerCase()
			)?.roleId ??
			allEmployeeOptions.find(
				(employee) => employee.value === LOGGED_IN_USER.id
			)?.roleId ??
			allEmployeeOptions.find(
				(employee) =>
					employee.email &&
					LOGGED_IN_USER.email &&
					employee.email.toLowerCase() === LOGGED_IN_USER.email.toLowerCase()
			)?.roleId ??
			null
		);
	}, [allEmployeeOptions, users]);
	const resolvedLoggedInRoleId = useMemo(
		() => resolveLoggedInRoleId(users) ?? currentUserRoleId,
		[currentUserRoleId, users]
	);
	const loggedInEmployeeHqTerritory = useMemo(() => {
		const matchById = allEmployeeOptions.find(
			(employee) => String(employee.value) === String(LOGGED_IN_USER.id)
		);
		if (matchById?.hqTerritory) return matchById.hqTerritory;

		const matchByEmail = allEmployeeOptions.find(
			(employee) =>
				employee.email &&
				LOGGED_IN_USER.email &&
				employee.email.toLowerCase() === LOGGED_IN_USER.email.toLowerCase()
		);
		if (matchByEmail?.hqTerritory) return matchByEmail.hqTerritory;

		if (hqTerritoryOptions.length === 1) {
			return hqTerritoryOptions[0]?.value ?? null;
		}

		return null;
	}, [allEmployeeOptions, hqTerritoryOptions]);
	// Half Day leave is only for head-office teams (IT/MIS/HR/PMT/Design).
	// Use the reliable role (custom_role_profile via the employee list), not the
	// host-supplied me.roleId which can be stale.
	const isHeadOfficeUser = useMemo(
		() => isHeadOfficeRole(resolvedLoggedInRoleId),
		[resolvedLoggedInRoleId]
	);
	// Meeting/Todo employee picker: show ALL employees, exactly like the Share
	// dialog (which uses `allEmployeeOptions`). This was previously scoped to the
	// logged-in user's department subtree via `resolveDepartmentRoleIds`, which
	// made the picker a smaller list than Share's. The employee query itself is
	// already unrestricted (active employees only), so no client filter is needed.
	const employeePickerOptions = useMemo(
		() => {
			const departmentByRoleId = new Map();

			elbritRoleEdges?.forEach(({ node }) => {
				if (!node?.role_id) return;
				departmentByRoleId.set(node.role_id, node.sales_team__name ?? null);
			});

			return allEmployeeOptions.map((employee) => ({
				...employee,
				department: departmentByRoleId.get(employee.roleId) ?? null,
			}));
		},
		[allEmployeeOptions, elbritRoleEdges]
	);
	const employeeDesignationOptions = useMemo(
		() =>
			[
				...new Set(
					employeePickerOptions
						.map((employee) => employee.role)
						.filter(Boolean)
				),
			].sort((left, right) => left.localeCompare(right)),
		[employeePickerOptions]
	);
	const employeeDepartmentOptions = useMemo(
		() =>
			[
				...new Set(
					employeePickerOptions
						.map((employee) => employee.department)
						.filter(Boolean)
				),
			].sort((left, right) => left.localeCompare(right)),
		[employeePickerOptions]
	);
	const employeePickerFilters = useMemo(
		() => ({
			facets: [
				{
					id: "role",
					label: "Designation",
					options: employeeDesignationOptions,
					getValue: (option) => option.role,
				},
				{
					id: "department",
					label: "Department",
					options: employeeDepartmentOptions,
					getValue: (option) => option.department,
				},
			].filter((facet) => facet.options.length > 0),
		}),
		[employeeDepartmentOptions, employeeDesignationOptions]
	);
	const meetingAttendanceEmployees = useMemo(() => {
		if (selectedTag !== TAG_IDS.MEETING || !isEditing) return [];

		const selectedEmployeeIds = (
			Array.isArray(employees) ? employees : employees ? [employees] : []
		)
			.map((employee) =>
				typeof employee === "object"
					? employee?.value ?? employee?.id ?? null
					: employee
			)
			.filter(Boolean)
			.map(String);

		const existingParticipants = event?.participants ?? [];

		return selectedEmployeeIds.map((employeeId) => {
			const employeeOption = employeePickerOptions.find(
				(option) => String(option.value) === employeeId
			);
			const existingParticipant = existingParticipants.find(
				(participant) =>
					participant.type === "Employee" &&
					String(participant.id) === employeeId
			);

			return {
				id: employeeId,
				name: employeeOption?.label ?? existingParticipant?.name ?? employeeId,
				attending: existingParticipant?.attending ?? "",
			};
		});
	}, [employeePickerOptions, employees, event?.participants, isEditing, selectedTag]);
	const shareUsers = useMemo(() => {
		if (users.length) {
			return users;
		}

		return allEmployeeOptions.map((employee) => ({
			id: employee.value,
			email: employee.email ?? null,
			roleId: employee.roleId ?? null,
		}));
	}, [allEmployeeOptions, users]);
	useEffect(() => {
		const isHQTourPlan = event?.tags === TAG_IDS.HQ_TOUR_PLAN;
		if (!isEditing) return;
		if (!event?.erpName) return;
		if (!isHQTourPlan) return;

		const fetchShares = async () => {
			const shares = await fetchDocSharesByDocument("Event", event.erpName);
			const shareEmployeeEmail = shares.map(x => x?.user?.name)
			const shareEmployeeIds = shareEmployeeEmail
				.map((x) => getEmployeeIdByEmail(x))
			form.setValue("shareEmployees", shareEmployeeIds, {
				shouldDirty: false,
				shouldValidate: true,
			});
		};

		fetchShares();
	}, [event?.erpName, event?.tags, isEditing]);
	// Must walk from `resolvedLoggedInRoleId`, not `currentUserRoleId`: the latter
	// prefers the host-supplied LOGGED_IN_USER.roleId, which comes from Employee
	// `role_id` and routinely disagrees with `custom_role_profile` — the field the
	// role hierarchy and users[].roleId are actually keyed on (e.g. an ABM whose
	// role_id still reads BE8-…, an RBM whose role_id still reads ABM2-…). Rooting
	// the walk at that stale value found no parent at all, so the auto-share to
	// the reporting officer and above silently produced an empty list.
	// EDITING REPAIRS MISSING SHARES, but only for the owner. Sharing used to
	// happen on create alone, so an event saved while the team data was missing
	// stayed unshared however often it was edited. Now the owner's edit sends
	// their managers again; the share sync re-reads existing shares on an edit
	// (skipExistingShareCheck is false then) and adds only the missing ones. A
	// manager editing someone else's event must not share it with the
	// manager's own bosses, so for them this stays empty.
	const isOwnEvent = useMemo(() => {
		if (!isEditing) return true;
		const me = String(LOGGED_IN_USER.email || "").toLowerCase();
		const ownerEmail = String(event?.ownerEmail || event?.owner?.email || "").toLowerCase();
		if (me && ownerEmail) return ownerEmail === me;
		return !!LOGGED_IN_USER.id && event?.ownerEmployeeId === LOGGED_IN_USER.id;
	}, [isEditing, event?.ownerEmail, event?.owner?.email, event?.ownerEmployeeId]);
	// THE LEAVE APPROVER IS THE MANAGER OF LAST RESORT. ERP scopes the Employee
	// and Role Profile lists by the viewer's User Permissions; an RBM limited to
	// their own Role Profile and Department (Anuj Sharma, E00629) gets back
	// themselves and their own role, so the walk above finds no manager at all.
	// Their own employee record still names their leave approver (on `me`), and
	// when the loaded team cannot even see that person, the team is incomplete,
	// not manager-less, so the event goes to the leave approver rather than to
	// nobody. A team that does include the approver is complete, and a walk that
	// finds nobody there really has nobody above it.
	const leaveApproverEmail = String(LOGGED_IN_USER.leave_approver || "").trim();
	const superiorUserIds = useMemo(() => {
		if (!isOwnEvent) return [];
		const superiors = resolvedLoggedInRoleId
			? resolveSuperiorShareUserIds(
				elbritRoleEdges,
				shareUsers,
				resolvedLoggedInRoleId
			).filter((userId) => userId !== LOGGED_IN_USER.email)
			: [];
		if (superiors.length || !leaveApproverEmail) return superiors;
		if (leaveApproverEmail.toLowerCase() === String(LOGGED_IN_USER.email || "").toLowerCase()) {
			return superiors;
		}
		const approverIsInTeam = shareUsers.some(
			(user) => String(user.email || "").toLowerCase() === leaveApproverEmail.toLowerCase()
		);
		return approverIsInTeam ? superiors : [leaveApproverEmail];
	}, [resolvedLoggedInRoleId, elbritRoleEdges, isOwnEvent, shareUsers, leaveApproverEmail]);
	// A NEW Event of a seat below an SM is shared up to the SM by ERP itself, in
	// the same save (Server Script "Elbrit Event Upline Share") — from the whole
	// tree, so it also reaches the managers in another department that this
	// browser cannot see. The app adds only what ERP does not: managers above the
	// SM. Sharing the rest again here would write every share twice, and cost the
	// phone 3–5 serial requests per save. An SM's own event, and a seat outside
	// the sales tree, keep the whole chain (ERP shares nothing for them); so do
	// edits, which repair older events, and ToDos, which ERP does not share.
	const newEventSuperiorUserIds = useMemo(() => {
		if (!isOwnEvent) return [];
		const aboveSm = resolveSuperiorShareUserIdsAboveSm(
			elbritRoleEdges,
			shareUsers,
			resolvedLoggedInRoleId
		);
		if (aboveSm === null) return superiorUserIds;
		return aboveSm.filter((userId) => userId !== LOGGED_IN_USER.email);
	}, [resolvedLoggedInRoleId, elbritRoleEdges, isOwnEvent, shareUsers, superiorUserIds]);
	// A leave is shared up the owner's chain like any event, but only as far as
	// the SM. With the team list incomplete it falls back, as above, to the leave
	// approver alone.
	const leaveShareUserIds = useMemo(() => {
		if (!isOwnEvent) return [];
		const upToSm = resolvedLoggedInRoleId
			? resolveSuperiorShareUserIdsUpTo(
				elbritRoleEdges,
				shareUsers,
				resolvedLoggedInRoleId
			).filter((userId) => userId !== LOGGED_IN_USER.email)
			: [];
		if (upToSm.length) return upToSm;
		return superiorUserIds.filter((userId) => userId === leaveApproverEmail);
	}, [resolvedLoggedInRoleId, elbritRoleEdges, isOwnEvent, shareUsers, superiorUserIds, leaveApproverEmail]);
	// Shared with the inline POB editor in the visit details dialog, so both
	// offer the same item list.
	const currentUserDepartments = useMemo(
		() => resolvePobDepartments(elbritRoleEdges, resolvedLoggedInRoleId),
		[elbritRoleEdges, resolvedLoggedInRoleId]
	);
	const hasResolvedDepartment = currentUserDepartments.length > 0;
	const isAutoShareableTag = (tag) => tag !== TAG_IDS.LEAVE;
	const collectManualShareEmails = (values) => {
		const emails = new Set();
		const value = values.shareEmployees;
		if (!value) return [];

		(Array.isArray(value) ? value : [value]).forEach((employee) => {
			if (!employee) return;
			const email =
				typeof employee === "object"
					? employee.email
					: allEmployeeOptions.find((opt) => opt.value === employee)?.email;
			if (email && email !== LOGGED_IN_USER.email) {
				emails.add(email);
			}
		});

		return [...emails];
	};
	const collectParticipantShareEmails = (values) => {
		const emails = new Set();
		const participantValues = values.employees
			? Array.isArray(values.employees)
				? values.employees
				: [values.employees]
			: [];

		participantValues.forEach((employee) => {
			if (!employee) return;

			const email =
				typeof employee === "object"
					? employee.email
					: allEmployeeOptions.find((opt) => opt.value === employee)?.email;

			if (email && email !== LOGGED_IN_USER.email) {
				emails.add(email);
			}
		});

		return [...emails];
	};
	const getShareUserIds = (values, superiors = superiorUserIds) =>
		isAutoShareableTag(values.tags)
			? Array.from(
					new Set(
						[
							...superiors.filter(Boolean),
							...collectParticipantShareEmails(values),
							...(values.tags === TAG_IDS.HQ_TOUR_PLAN
								? collectManualShareEmails(values)
								: []),
						].filter(Boolean)
					)
				)
			: [];
	useEffect(() => {
		if (!startDate || !endDate) return;

		if (endDate < startDate) {
			form.setValue("endDate", startDate, {
				shouldDirty: true,
				shouldValidate: true,
			});
		}
	}, [startDate, endDate]);
	// Sick leave needs a certificate from 3 working days: Sundays and the
	// employee's ERP holidays don't count towards it.
	const requiresMedical = useMemo(() => {
		if (selectedTag !== TAG_IDS.LEAVE) return false;
		if (leaveType !== "Sick Leave") return false;
		if (!startDate || !endDate) return false;

		const threshold =
			tagConfig.leave?.medicalCertificateAfterDays ?? 2;

		const workingDays = calculateTotalLeaveDays(
			startDate,
			endDate,
			leavePeriod === "Half",
			holidayDates
		);

		return workingDays > threshold;
	}, [selectedTag, leaveType, startDate, endDate, leavePeriod, holidayDates, tagConfig]);
	useEffect(() => {
		if (!requiresMedical && !isEditing) {
			form.setValue("medicalAttachment", undefined, {
				shouldDirty: false,
				shouldValidate: false,
			});
		}
	}, [requiresMedical, isEditing, form]);

	const isDoctorMulti = tagConfig.doctor?.multiselect === true;

	useEffect(() => {
		if (!isOpen) return;
		if (isEditing) return;

		resetFieldsOnTagChange();
		// ✅ CLEAR TITLE IF TAG HIDES IT
		if (tagConfig.hide?.includes("title")) {
			form.setValue("title", "", {
				shouldDirty: false,
				shouldValidate: false,
			});
		}
	}, [selectedTag]);

	/* ---------------------------------------------
	  Fetch POB ITEMS
	--------------------------------------------- */
	useEffect(() => {
		if (!isEditing) return;
		if (selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN) return;
		if (Number(pobGiven) !== 1) return;
		if (itemOptions.length) return;

		fetchItemsByDepartment(currentUserDepartments).then(setItemOptions);
	}, [currentUserDepartments, isEditing, itemOptions.length, pobGiven, selectedTag]);

	/* ---------------------------------------------
	  RESET POB ITEMS
	--------------------------------------------- */
	useEffect(() => {
		if (Number(pobGiven) !== 1) {
			form.setValue("fsl_doctor_item", [], {
				shouldDirty: true,
			});
		}
	}, [pobGiven]);

	/* ---------------------------------------------
		   Half day logic
		--------------------------------------------- */
	useEffect(() => {
		if (leavePeriod !== "Half") {
			form.setValue("halfDayDate", undefined, {
				shouldDirty: false,
				shouldValidate: false,
			});
			form.setValue("halfDayPosition", "FIRST_DAY", {
				shouldDirty: false,
				shouldValidate: false,
			});
		}
	}, [leavePeriod]); // 🔧 LEAVE HALF DAY FIX
	/* ---------------------------------------------
		   Longitude and latitude
		--------------------------------------------- */

	useEffect(() => {
		if (!isEditing) return;
		// Only act when the edit form is actually open — this dialog also mounts
		// (closed) behind the event-details popup, and we must not fetch device
		// location then or it spams a geolocation toast on every detail open.
		if (!isOpen) return;
		// Location is only relevant to Doctor Visit Plans (force-visit distance).
		// Once the visit is marked, its coordinates are history — asking the
		// device again on a later POB edit would overwrite them with wherever
		// the user happens to be.
		if (isVisitAlreadyRecorded) return;
		// Capturing the location is what marks the visit (attending = Yes), so
		// it only happens on the plan's own day — never ahead of it or after.
		if (!isVisitDay(event?.startDate)) return;
		if (selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN) return;
		// Start by itself only when the phone already allows location. In the
		// installed app an automatic request that needs the permission prompt
		// is refused without showing it (Sentry, 26 Oct: every "denied" capture
		// was automatic with permission "prompt", and the Request Location tap
		// that followed worked). Otherwise wait for that tap. "unknown" (no
		// Permissions API, older iPhones) keeps starting by itself as before.
		let stale = false;
		getLocationPermissionState().then((state) => {
			if (stale || state === "prompt" || state === "denied") return;
			handleRequestLocation("auto");
		});
		// Closing the form stops the GPS watch.
		return () => {
			stale = true;
			cancelLocationRequest();
		};
	}, [isEditing, isOpen, selectedTag, isVisitAlreadyRecorded, event?.startDate, backdateVersion]);
	useEffect(() => {
		if (!isOpen) {
			cancelLocationRequest();
			setLocationAccuracyM(null);
			locationAttemptRef.current = 0;
		}
	}, [isOpen]);
	/* ---------------------------------------------
	  Load Calendar Google Calendar 
	--------------------------------------------- */
	useEffect(() => {
		// With Google sync off there is nothing to ask Google about, and this
		// query used to run for every mounted dialog (the mobile "+" bar mounts
		// one per event type) on every calendar load.
		if (!calendarSyncEnabled) {
			setGoogleCalendarEnabled(false);
			return;
		}

		async function loadGoogleStatus() {
			const calendar = await fetchGoogleCalendarStatus(
				LOGGED_IN_USER.email
			);

			setGoogleCalendarEnabled(
				calendar?.enable === 1 &&
				!!calendar?.refresh_token &&
				!!calendar?.google_calendar_id
			);
		}

		loadGoogleStatus();
	}, [calendarSyncEnabled]);
	function cancelLocationRequest() {
		if (!locationAbortRef.current) return;
		locationAbortRef.current.abort();
		locationAbortRef.current = null;
		setIsResolvingLocation(false);
	}
	async function handleRequestLocation(trigger) {
		// One GPS watch at a time: the auto capture on open may still be running.
		if (locationAbortRef.current) return;
		const controller = new AbortController();
		locationAbortRef.current = controller;
		locationAttemptRef.current += 1;
		setIsResolvingLocation(true);
		try {
			const pos = await resolveLatLong(form, isEditing, toast, {
				signal: controller.signal,
				trigger,
				attempt: locationAttemptRef.current,
				visit: event?.erpName,
			});
			if (pos) setLocationAccuracyM(Math.round(pos.coords.accuracy));
		} finally {
			// A cancelled request has already been cleared, and a new one may
			// have started since.
			if (locationAbortRef.current === controller) {
				locationAbortRef.current = null;
				setIsResolvingLocation(false);
			}
		}
	}


	/* ---------------------------------------------
	   Leave Balance Fetching
	--------------------------------------------- */
	useEffect(() => {
		if (!isOpen || selectedTag !== TAG_IDS.LEAVE) return;
		let alive = true;
		setLeaveLoading(true);

		Promise.all([
			fetchEmployeeLeaveBalance(LOGGED_IN_USER.id),
			// Unreadable = not on probation: the normal leave types, as before.
			fetchProbationLeaveContext(LOGGED_IN_USER.id).catch((err) => {
				console.error("Probation check failed", err);
				return { onProbation: false, joiningDate: null, approved: [] };
			}),
		])
			.then(([data, probationContext]) => {
				if (!alive) return;
				setLeaveBalance(data);
				setProbation(probationContext);
			})
			.catch((err) => {
				console.error("Leave balance error", err);
				setLeaveBalance({});
			})
			.finally(() => {
				if (alive) setLeaveLoading(false);
			});

		return () => {
			alive = false;
		};
	}, [isOpen, selectedTag]);
	useEffect(() => {
		if (!isOpen || selectedTag !== TAG_IDS.LEAVE) return;
		let alive = true;

		fetchEmployeeHolidays(LOGGED_IN_USER.id)
			.then((dates) => {
				if (alive) setHolidayDates(dates);
			})
			.catch((err) => {
				// Without the list only Sundays are skipped, which can only ask
				// for a certificate more often, never less.
				console.error("Holiday list error", err);
			});

		return () => {
			alive = false;
		};
	}, [isOpen, selectedTag]);

	/* ---------------------------------------------
	   TODO: FORCE START DATE = NOW (HIDDEN)
	--------------------------------------------- */
	useEffect(() => {
		if (selectedTag !== TAG_IDS.TODO_LIST) return;
		if (isEditing) return;

		const now = new Date();

		form.setValue("startDate", now, {
			shouldDirty: false,
			shouldValidate: false,
		});
	}, [selectedTag]);

	/* ---------------------------------------------
	   LOAD PARTICIPANTS (UNCHANGED)
	--------------------------------------------- */
	useEffect(() => {
		if (!isOpen || !event?.participants?.length) return;
		if (!employeePickerOptions.length && !doctorOptions.length) return;

		const employeeIds = event.participants
			.filter(p => p.type === "Employee")
			.map(p => String(p.id));

		const doctorIds = event?.doctor
			? (Array.isArray(event.doctor) ? event.doctor : [event.doctor]).map((id) => String(id))
			: [];

		/* ---------- Employees ---------- */
		if (employeeIds.length) {
			const employeeValues = employeeIds
				.map(id => employeePickerOptions.find(o => o.value === id))
				.filter(Boolean);

			form.setValue(
				"employees",
				tagConfig.employee?.multiselect
					? employeeValues
					: employeeValues[0],
				{ shouldDirty: false }
			);
		}

		/* ---------- Doctors ---------- */
		if (doctorIds.length) {
			const doctorValues = doctorIds.map((id) => {
				return (
					doctorOptions.find((option) => option.value === id) ??
					id
				);
			});

			form.setValue(
				"doctor",
				tagConfig.doctor?.multiselect
					? doctorValues
					: doctorValues[0],
				{ shouldDirty: false }
			);
		}
	}, [
		isOpen,
		event?.participants,
		employeePickerOptions,
		doctorOptions,
	]);
	useEffect(() => {
		if (!isOpen || selectedTag !== TAG_IDS.MEETING || !isEditing) return;

		const currentValues = Array.isArray(form.getValues("meetingAttendance"))
			? form.getValues("meetingAttendance")
			: [];
		const currentMap = new Map(
			currentValues
				.filter((entry) => entry?.employeeId)
				.map((entry) => [String(entry.employeeId), entry.attending ?? ""])
		);

		const nextAttendance = meetingAttendanceEmployees.map((participant) => ({
			employeeId: participant.id,
			attending:
				currentMap.get(String(participant.id)) ??
				participant.attending ??
				"",
		}));

		const hasChanged =
			JSON.stringify(currentValues) !== JSON.stringify(nextAttendance);

		if (hasChanged) {
			form.setValue("meetingAttendance", nextAttendance, {
				shouldDirty: false,
				shouldValidate: false,
			});
		}
	}, [form, isEditing, isOpen, meetingAttendanceEmployees, selectedTag]);

	/* ---------------------------------------------
	   FORCE ALL-DAY CHECKBOX ONLY
	   ❌ No time/date mutation
	--------------------------------------------- */
	useEffect(() => {
		if (!tagConfig?.forceAllDay) return;

		// 1️⃣ Force allDay checkbox
		if (form.getValues("allDay") !== true) {
			form.setValue("allDay", true, {
				shouldDirty: false,
				shouldValidate: false,
			});
		}
	}, [selectedTag, startDate]);

	/* --------------------------------------------------
	   RESET FORM
	-------------------------------------------------- */
	// const initialDefaultsRef = useRef(form.getValues());

	useEffect(() => {
		if (!isOpen || isEditing) return;

		const now = new Date();

		let baseDate =
			(initialStartDateTs != null
				? new Date(initialStartDateTs)
				: null) ??
			(selectedDateTs != null
				? new Date(selectedDateTs)
				: null) ??
			now;
		// The clicked slot / selected day may be a past day this type can't use
		// (no backdate window for it): start on today, same clock time. This runs
		// on open and on every type switch, so it also covers switching types.
		if (pastDayRefusal(selectedTag, baseDate, now)) {
			baseDate = new Date(baseDate);
			baseDate.setFullYear(now.getFullYear(), now.getMonth(), now.getDate());
		}

		const currentValues = form.getValues();
		endDateTouchedRef.current = false;
		// Only the departure date is asked for a travel request.
		const startValue =
			selectedTag === TAG_IDS.TRAVEL_REQUEST
				? startOfDay(baseDate)
				: baseDate;

		form.reset({
			...currentValues,
			startDate: startValue,
			endDate: tagConfig.dateOnly
				? baseDate
				: addMinutes(baseDate, 60),
			tags: selectedTag,
		});
	}, [isOpen, selectedTag, isEditing, initialStartDateTs, selectedDateTs]);

	/* --------------------------------------------------
	   AUTO TITLE (SAFE)
	-------------------------------------------------- */
	useEffect(() => {
		if (isEditing) return;
		if (!tagConfig.autoTitle) return;

		const values = form.getValues();
		const nextTitle = tagConfig.autoTitle(values, {
			doctorOptions,
			employeeOptions: employeePickerOptions,
		});

		if (!nextTitle) return;

		if (values.title !== nextTitle) {
			form.setValue("title", nextTitle, {
				shouldDirty: false,
				shouldValidate: true, // 🔑 REQUIRED
			});
		}
	}, [selectedTag, hqTerritory, doctor, employees, doctorOptions, employeePickerOptions, isEditing,]);

	/* --------------------------------------------------
	   AUTO SELECT LOGGED IN USER
	-------------------------------------------------- */
	useEffect(() => {
		if (!selectedTag) return;

		loadParticipantOptionsByTag({ tag: selectedTag, employeeOptions: employeePickerOptions, hqTerritoryOptions, doctorOptions, setEmployeeOptions, setHqTerritoryOptions, setDoctorOptions, });

		// 🔒 ABSOLUTE GUARD
		if (isEditing) return;

		if (!tagConfig.employee?.autoSelectLoggedIn) return;

		const loggedInEmployee =
			employeePickerOptions.find(
				(e) => e.value === LOGGED_IN_USER.id
			);

		if (!loggedInEmployee) return;

		const value = tagConfig.employee.multiselect
			? [loggedInEmployee]
			: loggedInEmployee;

		form.setValue("employees", value, { shouldDirty: false });
	}, [selectedTag, employeePickerOptions]);

	/* ---------------------------------------------
   NON-MEETING DATE LOGIC (MEETING-LIKE)
   ✅ FIX – guarded writes only
--------------------------------------------- */
	useEffect(() => {
		if (isEditing) return;
		normalizeNonMeetingDates(
			form,
			startDate,
			selectedTag,
			endDateTouchedRef.current
		);
	}, [form, isEditing, selectedTag, startDate]);
	/* ---------------------------------------------
   MEETING TIME LOGIC (MERGED)
--------------------------------------------- */
	useEffect(() => {
		if (selectedTag !== TAG_IDS.MEETING) return;

		normalizeMeetingTimes(
			form,
			startDate,
			allDay,
			endDateTouchedRef.current
		);
	}, [startDate, allDay]);

	const resolveOwnerTeamName = useMemo(
		() => createTeamNameResolver(users, elbritRoleEdges),
		[users, elbritRoleEdges]
	);
	// The DR Tour Plan card selector lists `territoryDoctors` (fetched per HQ),
	// while `doctorOptions` is a capped global list that can miss that HQ's
	// doctors — so a picked ID has to be looked up in both.
	const findDoctorOption = (doctorId) =>
		doctorOptions.find((d) => d.value === doctorId) ??
		territoryDoctors.find((d) => d.value === doctorId);
	const buildDoctorVisitTitle = (doctorId, values) => {
		const doc = findDoctorOption(doctorId);
		if (!doc) return values.title || "DV";

		return composeDoctorVisitTitle(
			doc.label,
			resolveOwnerTeamName(event?.ownerEmployeeId || LOGGED_IN_USER.id)
		);
	};
	const createLocalEventId = (prefix = "local-event") =>
		`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const resetAndCloseDialog = () => {
		endDateTouchedRef.current = false;
		setPobFileChanges(EMPTY_POB_FILE_CHANGES);
		reset({
			title: "", description: "", employees: undefined,
			doctor: isDoctorMulti ? [] : undefined,
			status: "Open",
			priority: "Medium", attending: undefined, customer: undefined,
			pob_given: undefined,
			fsl_doctor_item: [], forceVisit: false,
			custom_force_visit_reason: "", leaveType: undefined,
			leavePeriod: "Full",
			halfDayDate: undefined,
			halfDayPosition: "FIRST_DAY",
			medicalAttachment: undefined, allocated_to: undefined,
			travelMode: TRAVEL_MODES.FLIGHT, travelFrom: "", travelTo: "", travelAttachment: undefined,
			assignedTo: [], custom_latitude: undefined, custom_longitude: undefined,
			hqTerritory: "",
			allDay: false,
		});
		onClose();
	};
	const openLeaveSheet = () => {
		setLeaveSheetDay(form.getValues("startDate") ?? initialStartDate ?? new Date());
		resetAndCloseDialog();
	};
	const openOtherSheet = () => {
		setOtherSheetDay(form.getValues("startDate") ?? initialStartDate ?? new Date());
		resetAndCloseDialog();
	};
	const finalize = (message) => {
		toast.success(message);
		travelRequestDraftRef.current = {};
		resetAndCloseDialog();
	};
	// Set when a submit from this form has already failed. A save can fail on the
	// wire (a deadlock surfacing after the row committed, a lost response) while
	// ERP has in fact stored the document — so a second press of Save would
	// insert a duplicate. Before re-creating, look for the document the previous
	// attempt may already have made and adopt it instead.
	const previousSubmitFailedRef = useRef(false);
	// A travel request is several ERP writes (Travel Request, Task, GM ToDos). What an
	// attempt already created is kept here, so pressing Save again after a later
	// step failed updates those documents instead of filing duplicates.
	const travelRequestDraftRef = useRef({});

	// One toast, updated in place, for however long a contended save takes. A
	// blocked attempt costs the server's whole lock timeout (50s by default), so
	// a save that eventually succeeds can take minutes — and with the dialog held
	// open and Save spinning, silence reads as a hung app. This says what is
	// happening and that closing the form would throw the work away.
	const CONTENTION_TOAST_ID = "event-save-contention";

	const reportSaveContention = ({ attempt, maxAttempts, elapsedMs }) => {
		toast.loading(
			`ERP is busy with this event — ${Math.round(elapsedMs / 1000)}s so far, retrying (${attempt} of ${maxAttempts}). Keep this open.`,
			{ id: CONTENTION_TOAST_ID, duration: Infinity }
		);
	};

	const createEventAdoptingPreviousAttempt = async (erpDoc, saveOptions) => {
		if (!erpDoc.name && previousSubmitFailedRef.current) {
			const existingName = await findExistingEventByNaturalKey({
				subject: erpDoc.subject,
				startsOn: erpDoc.starts_on,
				eventCategory: erpDoc.event_category,
			});

			if (existingName) {
				return { name: existingName, adopted: true };
			}
		}

		try {
			return await saveEvent(erpDoc, {
				...saveOptions,
				onContention: reportSaveContention,
			});
		} finally {
			toast.dismiss(CONTENTION_TOAST_ID);
		}
	};

	function normalizePobItemsForUI(items = []) {
		return items.map(row => ({
			item__name:
				typeof row.item__name === "string"
					? row.item__name
					: row.item?.name ?? "",
			qty: Number(row.qty),
			rate: Number(row.rate),
			amount: Number(row.amount),
		}));
	}


	const normalizeDoctorValueForEvent = (doctorValue, tagConfig) => {
		if (!doctorValue) return undefined;

		const normalizeOne = (value) => {
			if (typeof value === "object" && value !== null) {
				return value.value ?? value.code ?? value.name ?? undefined;
			}
			return value;
		};

		if (tagConfig.doctor?.multiselect) {
			const values = (Array.isArray(doctorValue)
				? doctorValue
				: [doctorValue])
				.map(normalizeOne)
				.filter(Boolean);
			return values.length ? values : undefined;
		}

		return normalizeOne(
			Array.isArray(doctorValue) ? doctorValue[0] : doctorValue
		);
	};
	const resolveDoctorCoordinateValue = (doctorValue, field) => {
		if (!doctorValue) return null;

		const oneDoctor = Array.isArray(doctorValue)
			? doctorValue[0]
			: doctorValue;

		if (typeof oneDoctor === "object" && oneDoctor !== null) {
			const value = oneDoctor[field];
			const numericValue = Number(value);
			return Number.isNaN(numericValue) ? null : numericValue;
		}

		const numericValue = Number(
			doctorResolvers.getDoctorFieldById(oneDoctor, field)
		);
		return Number.isNaN(numericValue) ? null : numericValue;
	};
	const buildCalendarEvent = ({
		event,
		values,
		erpDoc,
		savedName,
		tagConfig,
		employeeOptions,
		doctorOptions,
		ownerEmployeeIdOverride,
		ownerEmailOverride,
		ownerFullNameOverride,
	}) => {
		const shouldBeGreen =
			values.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
			erpDoc.status === "Completed";
		const normalizedStartDate = new Date(
			values.startDate ?? event?.startDate ?? new Date()
		);
		// Submitted value first, so an edited date range is reflected in the
		// optimistic calendar entry instead of snapping back to the saved one.
		const fallbackEndDate = new Date(
			values.endDate ?? event?.endDate ?? values.startDate ?? new Date()
		);
		const resolvedEndDate =
			values.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
			erpDoc.status === "Completed"
				? new Date(String(erpDoc.ends_on).replace(" ", "T"))
				: fallbackEndDate;
		const normalizedEndDate =
			resolvedEndDate < normalizedStartDate
				? normalizedStartDate
				: resolvedEndDate;

		const calendarEvent = {
			...(event ?? {}),
			erpName: savedName,
			id: event?.id ?? savedName,
			title: values.title,
			description: values.description,
			startDate: normalizedStartDate.toISOString(),
			endDate: normalizedEndDate.toISOString(),
			// Retain the last ERP-confirmed colour while this update is queued.
			// The server refresh turns a confirmed completed visit green.
			color:
				event?.color ??
				(shouldBeGreen ? "green" : tagConfig.fixedColor),
			tags: values.tags,
			allDay: values.allDay ?? event?.allDay ?? false,
			ownerEmployeeId: ownerEmployeeIdOverride,
			ownerEmail: ownerEmailOverride,
			ownerFullName: ownerFullNameOverride,
			owner: ownerEmployeeIdOverride
				? {
					id: ownerEmployeeIdOverride,
					email: ownerEmailOverride,
					fullName:
						ownerFullNameOverride ?? ownerEmployeeIdOverride,
				}
				: undefined,
			hqTerritory: values.hqTerritory || "",
			otherType: values.otherType || "",
			doctor: normalizeDoctorValueForEvent(values.doctor, tagConfig),
			doctorLatitude:
				resolveDoctorCoordinateValue(values.doctor, "custom_latitude") ??
				event?.doctorLatitude ??
				null,
			doctorLongitude:
				resolveDoctorCoordinateValue(values.doctor, "custom_longitude") ??
				event?.doctorLongitude ??
				null,
			roleId: values.roleId,
			forceVisit: values.forceVisit ?? false,
			custom_force_visit_reason:
				values.custom_force_visit_reason ?? "",
			distanceKm: values.distanceKm ?? null,
			event_participants: erpDoc.event_participants,
			attending: values.attending,
			participants: buildParticipantsWithDetails(
				erpDoc.event_participants,
				{ employeeOptions, doctorOptions }
			),
			status:
				values.tags === TAG_IDS.DOCTOR_VISIT_PLAN
					// Completion is durable only after ERP accepts the update. While
					// it is queued, keep the last confirmed status on the card; the
					// queue badge communicates the in-flight submission.
					? event?.status ?? erpDoc.status
					: event?.status,
		};

		if (values.tags === TAG_IDS.DOCTOR_VISIT_PLAN) {
			if (Number(values.pob_given) === 1 && Array.isArray(values.fsl_doctor_item)) {
				calendarEvent.fsl_doctor_item =
					normalizePobItemsForUI(values.fsl_doctor_item);
				calendarEvent.pob_given = 1;
			} else if (Number(values.pob_given) === 0) {
				calendarEvent.fsl_doctor_item = [];
				calendarEvent.pob_given = 0;
			} else {
				calendarEvent.fsl_doctor_item = event?.fsl_doctor_item ?? [];
				calendarEvent.pob_given = event?.pob_given;
			}
		}
		return calendarEvent;
	};
	useEffect(() => {
		if (!isOpen) return;
		if (!isEditing) return;
		if (!event?.allocated_to) return;
		if (!employeePickerOptions.length) return;

		// allocated_to is EMAIL
		const email = event.allocated_to.toLowerCase();

		// Resolve employee ID from email
		const employeeId =
			employeeResolvers.getEmployeeIdByEmail(email);

		if (!employeeId) return;

		// Find matching option object
		const employeeOption =
			employeePickerOptions.find(
				(opt) => opt.value === employeeId
			);

		if (!employeeOption) return;

		// Set full option object in form
		form.setValue("allocated_to", employeeOption, {
			shouldDirty: false,
		});
	}, [
		isOpen,
		isEditing,
		event?.allocated_to,
		employeePickerOptions,
	]);
	// ----------------------------------------------------
	// RULE B: Doctor Visit Plan tab only visible
	// if user has HQ Tour Plan for selected date
	// ----------------------------------------------------
	const matchedHqEvent = useMemo(() => {
		if (!startDate || !allEvents?.length) return null;

		const selectedDay = startOfDay(new Date(startDate));

		return allEvents.find((ev) => {
			if (ev.tags !== TAG_IDS.HQ_TOUR_PLAN) return false;

			const isParticipant = ev.participants?.some(
				(p) => p.id === LOGGED_IN_USER.id
			);

			if (!isParticipant) return false;

			const planStart = startOfDay(new Date(ev.startDate));
			const planEnd = endOfDay(new Date(ev.endDate));

			return selectedDay >= planStart && selectedDay <= planEnd;
		});
	}, [allEvents, startDate]);

	// THE USER'S OWN HQs: their own seat's and those of every seat under them
	// in the role tree (each Role Profile's custom_territory). A BE has one; an
	// ABM their BEs'; an RBM / SM their whole team's; an admin every one. Picked
	// on the DR Tour Plan form itself — there is no separate HQ Tour Plan step.
	const ownHqOptions = useMemo(
		() => resolveOwnHqOptions(allEmployeeOptions, elbritRoleEdges, resolvedLoggedInRoleId, loggedInEmployeeHqTerritory),
		[allEmployeeOptions, elbritRoleEdges, resolvedLoggedInRoleId, loggedInEmployeeHqTerritory]
	);
	// The user's own seat's HQ (Role Profile), else their Employee HQ.
	const ownSeatHq = useMemo(
		() => resolveSeatHqs(elbritRoleEdges, resolvedLoggedInRoleId).get(resolvedLoggedInRoleId) ?? loggedInEmployeeHqTerritory,
		[elbritRoleEdges, resolvedLoggedInRoleId, loggedInEmployeeHqTerritory]
	);
	// The HQ a new DR Tour Plan starts on: the day's HQ Tour Plan where an old
	// one exists, else the user's own seat's HQ, else their only one. With
	// several the user picks it on the form.
	const doctorVisitHqTerritory =
		matchedHqEvent?.hqTerritory ??
		(ownHqOptions.some((option) => option.value === ownSeatHq)
			? ownSeatHq
			: null) ??
		(ownHqOptions.length === 1 ? ownHqOptions[0].value : null);
	// EVERY ROLE books DR Tour Plans and Other Work directly now, the way a BE
	// always did: no HQ Tour Plan first. The HQ is chosen on the DR form from
	// ownHqOptions and saved on the visit exactly as the HQ plan's used to be.
	// Someone with no HQ anywhere in their team still has the old path.
	const hasValidHqTourPlan = !!matchedHqEvent;
	// No DR Tour Plan on a day with the user's own leave (see
	// lib/calendar/leaveDay). The chip is greyed and says why when pressed, and
	// the save is refused too, since the DR form's own date can be moved onto
	// such a day. An existing visit can still be edited.
	const doctorVisitBlockReasonText = useMemo(
		() =>
			isEditing
				? null
				: doctorVisitBlockReason(allEvents, LOGGED_IN_USER.id, startDate),
		[allEvents, isEditing, startDate]
	);
	const canCreateDoctorVisitDirectly = ownHqOptions.length > 0;
	const canUseDoctorVisitTag =
		hasValidHqTourPlan || canCreateDoctorVisitDirectly;
	// Only one HQ Tour Plan per person per day is allowed (enforced on save
	// below), so once the day has one the tag stops being offered for a NEW
	// event. Editing is exempt: the plan being edited is the one that matched,
	// and hiding its own tag would leave the form with no tag selected.
	const shouldHideHqTourPlanTag =
		canCreateDoctorVisitDirectly || (!isEditing && hasValidHqTourPlan);
	// A new event must never sit on a type this deployment doesn't offer. Without
	// this, a trigger asking for a disabled type (or a stale default) left the
	// form rendering that type's fields with no chip selected — e.g. tapping
	// "DR Tour Plan" and getting the Leave form.
	useEffect(() => {
		if (!isOpen || isEditing) return;
		if (!availableTags.length) return;
		if (availableTags.some((tag) => tag.id === selectedTag)) return;

		form.setValue("tags", firstFormTag.id, {
			shouldDirty: false,
			shouldValidate: true,
		});
	}, [availableTags, firstFormTag, form, isEditing, isOpen, selectedTag]);

	useEffect(() => {
		if (!isOpen || isEditing) return;
		// Until the role and HQ are known every user looks like a manager with no
		// HQ plan; switching now would push a BE's DR Tour Plan onto Leave.
		if (tagRoleLoading) return;

		if (selectedTag === TAG_IDS.HQ_TOUR_PLAN && shouldHideHqTourPlanTag) {
			form.setValue("tags", TAG_IDS.DOCTOR_VISIT_PLAN, {
				shouldDirty: false,
				shouldValidate: true,
			});
			return;
		}

		if (
			(selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN ||
				selectedTag === TAG_IDS.OTHER) &&
			!canUseDoctorVisitTag
		) {
			form.setValue("tags", TAG_IDS.LEAVE, {
				shouldDirty: false,
				shouldValidate: true,
			});
		}
	}, [
		canUseDoctorVisitTag,
		form,
		isEditing,
		isOpen,
		selectedTag,
		shouldHideHqTourPlanTag,
		tagRoleLoading,
	]);
	useEffect(() => {
		if (selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN) return;
		// A saved visit keeps the HQ it was planned on.
		if (isEditing) return;
		// The user's own pick stands, as long as it is one of their HQs.
		const currentHq = form.getValues("hqTerritory");
		if (currentHq && ownHqOptions.some((option) => option.value === currentHq)) return;
		if (!doctorVisitHqTerritory) return;
		if (currentHq === doctorVisitHqTerritory) return;

		form.setValue("hqTerritory", doctorVisitHqTerritory, {
			shouldDirty: true,
			shouldValidate: true,
		});
	}, [doctorVisitHqTerritory, form, isEditing, ownHqOptions, selectedTag]);
	// Other Work can be done at ANY HQ, so its picker lists every one (the
	// elbrit_all_hqs script, not the user-permission-narrowed Territory list).
	// A new one starts on the user's own seat's HQ.
	const allHqOptions = useAllHqs(isOpen && selectedTag === TAG_IDS.OTHER);
	useEffect(() => {
		if (selectedTag !== TAG_IDS.OTHER || isEditing) return;
		if (form.getValues("hqTerritory") || !ownSeatHq) return;
		form.setValue("hqTerritory", ownSeatHq, { shouldDirty: true, shouldValidate: true });
	}, [form, isEditing, ownSeatHq, selectedTag]);
	// Doctors belong to the HQ they were picked under: switching HQ on a new DR
	// Tour Plan drops the earlier picks rather than save them against the new
	// HQ. The first HQ the form is given is not a switch.
	const lastDoctorVisitHqRef = useRef(null);
	useEffect(() => {
		if (selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN || isEditing) {
			lastDoctorVisitHqRef.current = null;
			return;
		}
		const previous = lastDoctorVisitHqRef.current;
		lastDoctorVisitHqRef.current = hqTerritory || null;
		if (previous && hqTerritory && previous !== hqTerritory) {
			form.setValue("doctor", isDoctorMulti ? [] : undefined, { shouldDirty: true, shouldValidate: false });
		}
	}, [form, hqTerritory, isDoctorMulti, isEditing, selectedTag]);
	// ----------------------------------------------------
	// DR Tour Plan doctors come from the EMPLOYEE MAPPING only (the doctor's
	// custom_role_profile rows), and the HQ is the SEAT's (Role Profile
	// custom_territory, see resolveSeatHqs): the planned HQ picks the seats at
	// that HQ, among the user's own and those under them, and every doctor mapped
	// to those seats shows. Neither the Employee's HQ, the HQ on the mapping row
	// nor the doctor's territory counts. A BE gets their own seat's doctors, an
	// ABM theirs and their BEs' at that HQ, and so on up -- vacant seats
	// included; an admin every seat at that HQ.
	// ----------------------------------------------------
	const mappedRoleKey = useMemo(() => {
		if (!hqTerritory) return "";
		const roles = [];
		resolveSeatHqs(elbritRoleEdges, resolvedLoggedInRoleId).forEach((hq, roleId) => {
			if (hq === hqTerritory) roles.push(roleId);
		});
		return roles.sort().join("|");
	}, [elbritRoleEdges, hqTerritory, resolvedLoggedInRoleId]);
	const [mappedDoctorsLoading, setMappedDoctorsLoading] = useState(false);
	useEffect(() => {
		if (
			selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN ||
			!hqTerritory ||
			!mappedRoleKey
		) {
			setTerritoryDoctors([]);
			setMappedDoctorsLoading(false);
			return;
		}
		let alive = true;
		setMappedDoctorsLoading(true);
		fetchDoctorsByRoles(mappedRoleKey.split("|"), hqTerritory)
			.catch((error) => {
				console.error("Failed to load mapped doctors", error);
				return [];
			})
			.then((doctors) => {
				if (!alive) return;
				setTerritoryDoctors(doctors);
				setMappedDoctorsLoading(false);
			});
		return () => {
			alive = false;
		};
	}, [hqTerritory, selectedTag, mappedRoleKey]);
	// ----------------------------------------------------
	// Disabled dates for HQ Tour Plan (logged-in user only)
	// Prevent selecting dates where HQ already exists
	// ----------------------------------------------------

	// The HQ form has no employee field, so a plan is always for the logged-in
	// user. Scope the check to them: passing allowedEmployeeIds (a manager's
	// whole visible team) let a subordinate's plan disable the manager's dates.
	const ownHqEmployeeIds = useMemo(() => [LOGGED_IN_USER.id], []);

	// allEvents, not events: an active user/colour/status filter must not hide an
	// existing plan and let a duplicate through.
	const disabledHqDates = useMemo(
		() =>
			getDisabledHqDates(
				allEvents,
				ownHqEmployeeIds,
				event?.erpName ?? null
			),
		[allEvents, ownHqEmployeeIds, event?.erpName]
	);

	useEffect(() => {
		if (!customer) {
			form.setValue("pob_given", undefined, { shouldDirty: true });
			form.setValue("fsl_doctor_item", [], { shouldDirty: true });
		}
	}, [customer]);
	useEffect(() => {
		if (
			!isEditing ||
			selectedTag !== TAG_IDS.DOCTOR_VISIT_PLAN ||
			Number(pobGiven) !== 1
		) {
			return;
		}

		const territoryName = hqTerritory || event?.hqTerritory;
		if (!territoryName) {
			setCustomerOptions([]);
			return;
		}

		let cancelled = false;
		fetchAllCustomers()
			.then((customers) => {
				if (cancelled) return;
				const narrowedCustomers = customers
					.filter((customer) => customer.territory === territoryName)
					.map((customer) => ({
						label: customer.name,
						value: customer.name,
						territory: customer.territory ?? null,
					}));

				setCustomerOptions(narrowedCustomers);
			})
			.catch((error) => {
				console.error("Failed to fetch accessible customers", error);
				if (!cancelled) {
					setCustomerOptions([]);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [
		event?.hqTerritory,
		hqTerritory,
		isEditing,
		pobGiven,
		selectedTag,
		setCustomerOptions,
	]);
	const isMutationPending = form.formState.isSubmitting;
	useEffect(() => {
		if (typeof window === "undefined" || !isMutationPending) return;

		const handleBeforeUnload = (browserEvent) => {
			browserEvent.preventDefault();
			browserEvent.returnValue = "";
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", handleBeforeUnload);
		};
	}, [isMutationPending]);

	const handleDialogOpenChange = (nextOpen) => {
		if (!nextOpen && isMutationPending) return;
		if (nextOpen) {
			// Every event type can legitimately be switched off (see the
			// eventTypes / eventTypesMode props). There is then nothing valid to
			// create, so don't open a form whose type picker is empty.
			if (!isEditing && !availableTags.length) {
				toast.error("No event types are enabled");
				return;
			}
			// Central guard for EVERY entry point that opens this form (header,
			// day-cell click, mobile add): if the user is on an APPROVED leave on
			// the target day, don't open — creating an event is pointless then.
			if (
				!isEditing &&
				isEmployeeOnApprovedLeave(
					allEvents,
					LOGGED_IN_USER.id,
					initialStartDate ?? selectedDate
				)
			) {
				toast.error("You're on leave on this day");
				return;
			}
			// Files picked before a Cancel are not carried into the next open.
			setPobFileChanges(EMPTY_POB_FILE_CHANGES);
			onOpen();
			return;
		}
		onClose();
	};
	// Back closes the dialog through the design system's overlay (a popover
	// stacked on top closes first, being its own layer). One exception: with a
	// field focused, back only drops the soft keyboard — a half-filled form is
	// not lost to a stray press. The overlay re-arms back when it stays open.
	// `details` is absent for a back press and says "close-watcher" for
	// Android's own close request.
	const handleModalOpenChange = (nextOpen, details) => {
		const backPress = !details || details.reason === "close-watcher";
		if (!nextOpen && backPress && isEditableElement(document.activeElement)) {
			document.activeElement.blur();
			return;
		}
		handleDialogOpenChange(nextOpen);
	};
	const handleDefaultEvent = async (values) => {
		// Google sync is the switch for everything Google, Meet included: ERP
		// cannot attach a Meet link to an event it never syncs.
		const shouldSyncGoogleCalendar = calendarSyncEnabled;
		const normalizedDoctorValue =
			values.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
				(!values.doctor ||
					(Array.isArray(values.doctor) && !values.doctor.length))
				? event?.doctor
				: values.doctor;
		const normalizedValues = {
			...values,
			doctor: normalizedDoctorValue,
		};
		// Admin Day / Chemist Day carry no title or description of their own:
		// the type is the title, and anything typed under another type is dropped.
		if (
			values.tags === TAG_IDS.OTHER &&
			!OTHER_WORK_TYPES_WITH_DETAILS.includes(values.otherType)
		) {
			normalizedValues.title = values.otherType;
			normalizedValues.description = "";
		}
		let quotationName =
			event?.reference_docname || null;
		let quotationDoc = null;

		// Only for Doctor Visit Plan
		if (
			normalizedValues.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
			Number(normalizedValues.pob_given) === 1
		) {
			const selectedDoctor = Array.isArray(normalizedValues.doctor)
				? normalizedValues.doctor[0]
				: normalizedValues.doctor;
			const doctorId =
				typeof selectedDoctor === "object"
					? selectedDoctor?.value
					: selectedDoctor;

			quotationDoc =
				mapDoctorVisitToQuotation({
					values: normalizedValues,
					doctorId,
					existingName: quotationName,
					eventName: event?.erpName,
				});
			quotationName = quotationDoc.name ?? quotationName;
		}
		// When the form actually exposes End Date, the submitted value must win:
		// passing the saved end date as a fallback made the mapper keep the old
		// one, so edited end dates never reached ERP. Tags that hide the field
		// (e.g. Doctor Visit Plan) still fall back to the stored value.
		const isEndDateEditable =
			isFieldVisible("endDate") && !isEditReadOnlyField("endDate");
		const erpDoc = mapFormToErpEvent(normalizedValues, {
			erpName: event?.erpName,
			employeeResolvers,
			doctorResolvers,
			existingEventParticipants: event?.event_participants ?? [],
			existingEndDate: isEndDateEditable ? null : event?.endDate ?? null,
			enableGoogleCalendarSync: shouldSyncGoogleCalendar,
			googleCalendar:
				shouldSyncGoogleCalendar && googleCalendarEnabled
					? LOGGED_IN_USER.email
					: "IT Elbrit"
		});

		if (quotationName) {
			erpDoc.reference_doctype = "Quotation";
			erpDoc.reference_docname = quotationName;
		}
		// The Event's doctor point is the one the distance was measured to. Once
		// someone has marked the visit it stays where it is, so later saves (POB,
		// a colleague's mark) don't put the doctor record's point back.
		let visitPlace = null;
		if (
			event?.erpName &&
			normalizedValues.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
			String(erpDoc[ERP_EVENT_FIELDS.doctorWrite]) === String(visitDoctorId)
		) {
			const alreadyMarked = event.participants?.some(
				(p) => p?.type === "Employee" && p?.custom_visit_time
			);
			visitPlace =
				(alreadyMarked && toPoint(event.doctorLatitude, event.doctorLongitude)) ||
				measuredPlace;
		}
		if (visitPlace) {
			erpDoc[ERP_EVENT_FIELDS.doctorLatitudeWrite] = visitPlace.lat;
			erpDoc[ERP_EVENT_FIELDS.doctorLongitudeWrite] = visitPlace.lng;
		}
		const calendarEvent = buildCalendarEvent({
			event,
			values: normalizedValues,
			erpDoc,
			savedName: event?.erpName ?? createLocalEventId("local-event"),
			tagConfig,
			employeeOptions: employeePickerOptions,
			doctorOptions,
			ownerEmployeeIdOverride:
				event?.ownerEmployeeId || LOGGED_IN_USER.id,
			ownerEmailOverride:
				event?.ownerEmail || LOGGED_IN_USER.email,
			ownerFullNameOverride:
				event?.ownerFullName || LOGGED_IN_USER.name,
		});
		if (visitPlace) {
			calendarEvent.doctorLatitude = visitPlace.lat;
			calendarEvent.doctorLongitude = visitPlace.lng;
		}
		ensureDoctorOptionsAvailable(normalizedValues.doctor);

		// Straight to ERP, and we wait for it. `form.formState.isSubmitting` keeps
		// the Save button busy and `handleDialogOpenChange` refuses to close while
		// that is true, so the user sees the write happening. If it throws,
		// `onSubmit` catches it, shows the real ERP message and leaves the form
		// open with their input intact — nothing is written to the calendar that
		// ERP does not have.
		const workingDoc = { ...erpDoc };

		if (quotationDoc) {
			const savedQuotation = await saveDocToQuotation(quotationDoc);
			if (savedQuotation?.name) {
				workingDoc.reference_doctype = "Quotation";
				workingDoc.reference_docname = savedQuotation.name;
			}
		}

		const savedEvent = await createEventAdoptingPreviousAttempt(workingDoc, {
			shareWithUserIds: getShareUserIds(
				values,
				event?.erpName ? superiorUserIds : newEventSuperiorUserIds
			),
			// Sharing is follow-up work on a document ERP has already committed,
			// so it must not hold up the save the user is waiting on.
			deferShareSync: true,
			skipExistingShareCheck: !event?.erpName,
			// Rebuild the participant table from ERP at write time and touch
			// only this user's row, so marking your own visit can't wipe a
			// colleague's on a shared visit (see mergeParticipantRows).
			...(event?.erpName && {
				mergeParticipants: {
					actingEmployeeId: LOGGED_IN_USER.id,
					recomputeDoctorVisitStatus:
						values.tags === TAG_IDS.DOCTOR_VISIT_PLAN,
				},
			}),
		});

		const savedCalendarEvent = {
			...calendarEvent,
			erpName: savedEvent.name,
			id: savedEvent.name,
			reference_doctype: workingDoc.reference_doctype
				? { name: workingDoc.reference_doctype }
				: calendarEvent.reference_doctype,
			reference_docname:
				workingDoc.reference_docname ?? calendarEvent.reference_docname,
		};

		if (event?.erpName) {
			updateEvent(savedCalendarEvent);
		} else {
			addEvent(savedCalendarEvent);
		}

		// Files hang on the Quotation, so they go up once it is saved. A file that
		// fails does not undo the visit or the POB; the user is told which.
		if (quotationDoc && workingDoc.reference_docname) {
			const { failed } = await savePobFiles(
				workingDoc.reference_docname,
				pobFileChanges
			);
			if (failed.length) toast.warning(describeFailedPobFiles(failed));
		}

		finalize(isEditing ? "Event updated" : "Event created");
	};
	const handleDoctorVisitPlan = async (values) => {
		const shouldSyncGoogleCalendar = calendarSyncEnabled;
		const normalizedDoctors = (Array.isArray(values.doctor)
			? values.doctor
			: [values.doctor]
		).map((d) =>
			typeof d === "object"
				? d
				: findDoctorOption(d) ?? d
		);

		const totalDoctors = normalizedDoctors.length;
		// One doctor at a time, not Promise.all: these are concurrent writes to
		// the same ERP table by the same user, which is exactly what produces the
		// MySQL lock timeouts saveEvent has to retry around. Serial is a little
		// slower for a multi-doctor plan and materially more likely to land.
		const remainingDoctors = [];
		let lastError = null;

		for (const doctor of normalizedDoctors) {
			const doctorId =
				typeof doctor === "object" ? doctor.value : doctor;
			const computedTitle = buildDoctorVisitTitle(doctorId, values);

			const enrichedValues = {
				...values,
				title: computedTitle,
				doctor,
			};
			ensureDoctorOptionsAvailable(doctor);
			const erpDoc = mapFormToErpEvent(enrichedValues, {
				employeeResolvers,
				doctorResolvers,
				enableGoogleCalendarSync: shouldSyncGoogleCalendar,
				googleCalendar:
					shouldSyncGoogleCalendar && googleCalendarEnabled
						? LOGGED_IN_USER.email
						: "IT Elbrit"
			});

			try {
				const savedEvent = await createEventAdoptingPreviousAttempt(erpDoc, {
					shareWithUserIds: newEventSuperiorUserIds,
					// The Event is committed by the time this runs; sharing is
					// follow-up work and must not hold up the user's save.
					deferShareSync: true,
					skipExistingShareCheck: true,
				});

				// Built from the name ERP just gave us, so what lands on the
				// calendar is a real document — there is no local-only event that
				// can later turn out never to have been saved.
				addEvent(
					buildCalendarEvent({
						values: enrichedValues,
						erpDoc,
						savedName: savedEvent.name,
						tagConfig,
						employeeOptions: employeePickerOptions,
						doctorOptions,
						ownerEmployeeIdOverride: LOGGED_IN_USER.id,
						ownerEmailOverride: LOGGED_IN_USER.email,
						ownerFullNameOverride: LOGGED_IN_USER.name,
					})
				);
			} catch (error) {
				console.error(
					`Failed to create Doctor Visit for ${doctorId}`,
					error
				);
				// This loop swallows the error so the other doctors still get
				// saved, so onSubmit's catch never runs — set the flag here, or a
				// retry of this doctor could duplicate a document ERP already has.
				previousSubmitFailedRef.current = true;
				lastError = error;
				remainingDoctors.push(doctor);
			}
		}

		const successCount = totalDoctors - remainingDoctors.length;

		if (!remainingDoctors.length) {
			finalize(
				`${successCount} Doctor Visit event${successCount > 1 ? "s" : ""} created`
			);
			return;
		}

		// Leave the form open holding only the doctors that did NOT get saved, so
		// pressing Save again retries just those. Re-submitting the whole list
		// would create a second event for the doctors that already succeeded.
		if (successCount > 0) {
			form.setValue("doctor", remainingDoctors, {
				shouldValidate: false,
				shouldDirty: true,
			});
		}

		const reason = lastError?.message ?? "Please try again.";

		toast.error(
			successCount > 0
				? `Created ${successCount} of ${totalDoctors}. ${remainingDoctors.length} left in the form to retry — ${reason}`
				: `Could not create the Doctor Visit. ${reason}`
		);
	};

	const handleLeave = async (values) => {
		try {
			const totalLeaveDays = calculateTotalLeaveDays(
				values.startDate,
				values.endDate,
				values.leavePeriod === "Half"
			);

			if (
				values.leaveType === "Casual Leave" &&
				totalLeaveDays > 3
			) {
				toast.error("Casual Leave cannot be longer than 3");
				return;
			}

			// PROBATIONARY LEAVE OVER ITS LIMIT: filed as separate leaves -- the
			// days the monthly limit covers as Probationary Leave, the rest as
			// Leave Without Pay (lib/calendar/probationLeave). Each is an
			// ordinary Leave Application with the same approvers and shares.
			if (
				values.leaveType === PROBATION_LEAVE_TYPE &&
				probationSplit &&
				probationSplit.lopDays > 0
			) {
				if (isEditing) {
					toast.error(
						`This leave is now over the Probationary Leave limit (${probationSplit.paidDays} day${probationSplit.paidDays === 1 ? "" : "s"} allowed). Shorten it, or cancel it and apply again — the extra days are then filed as Leave Without Pay.`
					);
					return;
				}
				const toDate = (s) => {
					const [y, m, d] = s.split("-").map(Number);
					return new Date(y, m - 1, d);
				};
				const saved = [];
				for (const part of probationSplit.parts) {
					const partValues = {
						...values,
						leaveType: part.leaveType,
						startDate: toDate(part.from),
						endDate: toDate(part.to),
						leavePeriod: part.halfDay ? "Half" : "Full",
						halfDayPosition: part.halfDay && part.halfDayDate === part.to && part.from !== part.to ? "LAST_DAY" : "FIRST_DAY",
						medicalAttachment: undefined,
					};
					const partDoc = mapFormToErpLeave(partValues, { holidayDates });
					delete partDoc.custom_attachement;
					try {
						const savedPart = await saveLeaveApplication(partDoc, {
							shareWithUserIds: leaveShareUserIds,
							deferShareSync: true,
							skipExistingShareCheck: true,
						});
						const partLeave = mapErpLeaveToCalendar({
							...partDoc,
							name: savedPart.name,
							employee_name: LOGGED_IN_USER.name,
							color: "#DC2626",
						});
						addEvent({ ...partLeave, erpName: savedPart.name, id: savedPart.name });
						saved.push(part);
					} catch (partError) {
						// What is already filed stays filed; say exactly what is missing.
						const label = (p) => `${p.leaveType === PROBATION_LEAVE_TYPE ? PROBATION_LEAVE_LABEL : "Leave Without Pay"} ${p.from}${p.to !== p.from ? ` to ${p.to}` : ""}`;
						const message = partError?.response?.errors?.[0]?.message || partError?.message || "ERP refused it";
						toast.error(
							(saved.length ? `Filed: ${saved.map(label).join(", ")}. ` : "") +
							`Could not file ${label(part)}: ${message}`
						);
						return;
					}
				}
				finalize(
					`Leave applied: ${probationSplit.paidDays} day${probationSplit.paidDays === 1 ? "" : "s"} Probationary Leave + ${probationSplit.lopDays} day${probationSplit.lopDays === 1 ? "" : "s"} Leave Without Pay`
				);
				return;
			}

			const currentLeaveBalance =
				leaveBalance?.[values.leaveType] ?? null;
			const isLeaveWithoutPay =
				currentLeaveBalance?.isLeaveWithoutPay === true;
			const availableLeaveBalance = Number(
				currentLeaveBalance?.available ?? 0
			);

			if (
				!isLeaveWithoutPay &&
				currentLeaveBalance &&
				availableLeaveBalance <= 0
			) {
				toast.error(
					`${values.leaveType} balance is zero. Leave cannot be applied.`
				);
				return;
			}

			if (
				!isLeaveWithoutPay &&
				currentLeaveBalance &&
				leaveDays > availableLeaveBalance
			) {
				toast.error(
					`${values.leaveType} balance is insufficient for ${leaveDays} day${leaveDays === 1 ? "" : "s"}.`
				);
				return;
			}

			if (requiresMedical && !values.medicalAttachment) {
				toast.error("Medical certificate required");
				return;
			}

			const leaveDoc = mapFormToErpLeave(values, {
				erpName: event?.erpName,
				holidayDates,
			});
			delete leaveDoc.custom_attachement;

			const calendarLeave = mapErpLeaveToCalendar({
				...leaveDoc,
				name: event?.erpName ?? createLocalEventId("local-leave"),
				employee_name: LOGGED_IN_USER.name,
				color: "#DC2626",
			});

			// Shared up to the SM after the save, in the background: a DocShare
			// the applicant isn't permitted to create must not fail the leave.
			// An edit re-checks existing shares and adds only the missing ones.
			const savedLeave = await saveLeaveApplication(leaveDoc, {
				erpName: event?.erpName,
				shareWithUserIds: leaveShareUserIds,
				deferShareSync: true,
				skipExistingShareCheck: !isEditing,
			});

			// The application exists in ERP from here on. A certificate that fails
			// to upload is reported, but it must not make a saved leave look
			// unsaved — re-submitting would file a second application.
			let uploadedFileUrl = null;

			if (values.medicalAttachment instanceof File) {
				try {
					const uploadResult = await uploadLeaveMedicalCertificate(
						{ medicalAttachment: values.medicalAttachment },
						savedLeave.name,
						AUTH_CONFIG.erpUrl,
						AUTH_CONFIG.authToken
					);

					if (uploadResult?.fileUrl) {
						await updateLeaveAttachment(
							savedLeave.name,
							uploadResult.fileUrl
						);
						uploadedFileUrl = uploadResult.fileUrl;
					}
				} catch (uploadError) {
					console.error(
						`Medical certificate upload failed for ${savedLeave.name}`,
						uploadError
					);
					toast.error(
						"Leave was saved, but the medical certificate did not upload. Edit the leave to attach it again."
					);
				}
			} else if (typeof values.medicalAttachment === "string") {
				uploadedFileUrl = values.medicalAttachment;
			}

			const savedCalendarLeave = {
				...calendarLeave,
				erpName: savedLeave.name,
				id: savedLeave.name,
				...(uploadedFileUrl
					? { medicalAttachment: uploadedFileUrl }
					: {}),
			};

			if (event?.erpName) {
				updateEvent(savedCalendarLeave);
			} else {
				addEvent(savedCalendarLeave);
			}

			finalize(isEditing ? "Leave updated" : "Leave applied");

		} catch (error) {
			console.error("Leave submission error:", error);

			// 🔥 Extract GraphQL error message if available
			const message =
				error?.response?.errors?.[0]?.message ||
				error?.message ||
				"Something went wrong while applying leave.";

			toast.error(message);
		}
	};
	// Travel requests are not calendar Events: they live only in ERP as a
	// Travel Request plus a Procurement Task assigned to each GM to approve.
	const handleTravelRequest = async (values) => {
		const employee = {
			id: LOGGED_IN_USER.id,
			name: LOGGED_IN_USER.name,
			email: LOGGED_IN_USER.email,
		};
		const draft = travelRequestDraftRef.current;
		// Editing a draft updates the request (and its Task) in place.
		if (isEditing && !draft.travelRequestName) {
			draft.travelRequestName = event.erpName;
		}

		// Upload first (public, unattached) so the request is written once,
		// already carrying its proof link. A proof kept from before is its URL.
		if (values.travelAttachment instanceof File && !draft.proofUrl) {
			const upload = await uploadFileToDoc({
				file: values.travelAttachment,
				erpUrl: AUTH_CONFIG.erpUrl,
				authToken: AUTH_CONFIG.authToken,
				isPrivate: false,
			});
			draft.proofUrl = upload?.fileUrl;
		} else if (typeof values.travelAttachment === "string") {
			draft.proofUrl = values.travelAttachment;
		}

		if (isEditing || !draft.travelRequestSaved) {
			const savedTravelRequest = await saveTravelRequest(
				mapFormToErpTravelRequest(values, {
					employee,
					proofUrl: draft.proofUrl,
					existingName: draft.travelRequestName,
				})
			);
			draft.travelRequestName = savedTravelRequest.name;
			draft.travelRequestSaved = true;
		}

		// The Procurement Task. Editing a draft updates the Task already filed
		// for it (or files it, if an earlier attempt never got that far).
		if (isEditing && draft.taskName === undefined) {
			draft.taskName = await findProcurementTaskName(draft.travelRequestName);
		}
		if (isEditing || !draft.taskName) {
			const savedTask = await saveProcurementTask(
				mapTravelRequestToTask(values, {
					travelRequestName: draft.travelRequestName,
					employee,
					project: await resolveProcurementProject(),
					existingName: draft.taskName,
				})
			);
			draft.taskName = savedTask.name;
		}

		// The Task is assigned to every GM (ERP's own assignment: a ToDo per GM),
		// which is how it reaches — only — the GMs' calendars.
		if (!draft.approvalTodosSaved) {
			const [approvers, existingTodos] = await Promise.all([
				fetchTravelApprovers(),
				isEditing ? findTodosFor("Task", draft.taskName) : [],
			]);
			if (!approvers.length) {
				toast.warning("No GM found to approve this travel request.");
			}
			draft.approvalTodos ??= {};
			for (const approver of approvers) {
				const existingName =
					draft.approvalTodos[approver.email] ??
					existingTodos.find((todo) => todo.allocatedTo === approver.email)?.name;
				const savedTodo = await saveApprovalTodo(
					mapTaskAssignmentToApprover(values, {
						taskName: draft.taskName,
						travelRequestName: draft.travelRequestName,
						employee,
						approver,
						existingName,
					})
				);
				draft.approvalTodos[approver.email] = savedTodo.name;
			}
			draft.approvalTodosSaved = true;
		}

		// Shown on the calendar straight away, in the same shape the calendar
		// reads Travel Requests back from ERP.
		const calendarTravelRequest = mapErpTravelRequestToCalendar({
			name: draft.travelRequestName,
			docstatus: 0,
			travel_proof: draft.proofUrl,
			description: values.description,
			employee_name: employee.name,
			employee: { name: employee.id, company_email: employee.email },
			itinerary: [buildItineraryRow(values)],
		});
		if (calendarTravelRequest) {
			const entry = { ...calendarTravelRequest, ownerFullName: employee.name };
			if (isEditing) updateEvent(entry);
			else addEvent(entry);
		}

		finalize(isEditing ? "Travel request updated" : "Travel request saved as draft");
	};
	const handleTodo = async (values) => {
		const todoDoc = mapFormToErpTodo(values, employeeResolvers, {
			erpName: event?.erpName,
		});

		const calendarTodo = enrichTodoOwner(
			mapErpTodoToCalendar({
				...todoDoc,
				name: event?.erpName ?? createLocalEventId("local-todo"),
			}),
			employeeResolvers
		);

		const savedTodo = await saveDocToErp(todoDoc, {
			shareWithUserIds: getShareUserIds(values),
			deferShareSync: true,
			skipExistingShareCheck: !event?.erpName,
		});

		const savedCalendarTodo = {
			...calendarTodo,
			erpName: savedTodo.name,
			id: savedTodo.name,
			referenceType: event?.referenceType,
			referenceName: event?.referenceName,
		};

		// A GM closing their assignment of a travel request's Procurement Task
		// completes the Task and approves the request.
		const approvedTravelRequest = travelRequestNameFromTodo(event);
		if (
			isTravelApprovalTodo(event) &&
			approvedTravelRequest &&
			event.status !== "Closed" &&
			values.status === "Closed"
		) {
			try {
				await approveTravelRequest(approvedTravelRequest, {
					taskName: event.referenceType === "Task" ? event.referenceName : undefined,
					closedTodoName: savedTodo.name,
				});
				toast.success(`Travel request ${approvedTravelRequest} approved`);
			} catch (error) {
				toast.error(
					error?.response?.errors?.[0]?.message ||
					error?.message ||
					"Todo closed, but the travel request could not be approved."
				);
			}
		}

		if (event?.erpName) {
			updateEvent(savedCalendarTodo);
		} else {
			addEvent(savedCalendarTodo);
		}

		finalize(isEditing ? "Todo updated" : "Todo created");
	};
	const onInvalid = (errors) => {
		const shown = showFirstFormErrorAsToast(errors);
		if (!shown) {
			toast.error("Please fill in all required fields before submitting.");
		}
	};
	const submitHandlers = useSubmissionRouter({
		isEditing,
		handleLeave,
		handleTodo,
		handleDoctorVisitPlan,
		handleTravelRequest,
		handleDefaultEvent,
	});

	// ----------------------------------------------------
	// FINAL SUBMIT HANDLER (HQ validation guard)
	// ----------------------------------------------------

	// RULES RE-CHECKED ON SAVE. The pickers, chips and the greyed Save button
	// enforce these as the user fills the form, but a value can still arrive
	// another way (a past slot, a date moved after the form opened, Enter in a
	// text box, an HQ chip cleared after picking doctors), so the save itself
	// refuses what the form would not let the user pick.
	const saveRefusal = (values) => {
		const tag = values.tags;
		const dateChanged =
			isEditing &&
			values.startDate &&
			event?.startDate &&
			startOfDay(new Date(values.startDate)).getTime() !==
				startOfDay(new Date(event.startDate)).getTime();
		if (!isEditing || dateChanged) {
			const pastDay = pastDayRefusal(tag, values.startDate);
			if (pastDay) return pastDay;
			if (
				tag !== TAG_IDS.LEAVE &&
				isEmployeeOnApprovedLeave(allEvents, LOGGED_IN_USER.id, values.startDate)
			) {
				return "You're on leave on this day";
			}
		}
		if (isEditing) {
			// The type's edit lock (past days etc.), as the details dialog applies
			// it to the Edit button; a failed sync stays editable there too.
			const allowEdit = (TAG_FORM_CONFIG[event?.tags] ?? TAG_FORM_CONFIG.DEFAULT)?.ui?.allowEdit;
			if (event?.__syncStatus !== "failed" && allowEdit && !allowEdit(event)) {
				return "This event can no longer be changed.";
			}
			return isDoctorVisitWithoutLocation
				? "Your location is needed to mark this visit. Allow location and try again."
				: null;
		}
		if ((tag === TAG_IDS.OTHER || tag === TAG_IDS.DOCTOR_VISIT_PLAN) && !values.hqTerritory) {
			return "Pick the HQ to submit.";
		}
		if (tag === TAG_IDS.DOCTOR_VISIT_PLAN) {
			// Only the user's own HQs (or the day's old HQ Tour Plan's HQ).
			if (
				values.hqTerritory !== matchedHqEvent?.hqTerritory &&
				!ownHqOptions.some((option) => option.value === values.hqTerritory)
			) {
				return `${values.hqTerritory} is not one of your HQs. Pick the HQ again.`;
			}
			// Every doctor must be one listed for the picked HQ.
			if (mappedDoctorsLoading) return "The HQ's doctors are still loading. Try again in a moment.";
			const picks = (Array.isArray(values.doctor) ? values.doctor : [values.doctor])
				.filter(Boolean)
				.map((pick) => (typeof pick === "object" ? pick.value : pick));
			if (picks.some((id) => !territoryDoctors.some((d) => d.value === id))) {
				return `Some picked doctors are not in ${values.hqTerritory}. Pick the doctors again.`;
			}
		}
		return null;
	};

	const onSubmit = async (values) => {
		const refusal = saveRefusal(values);
		if (refusal) {
			toast.error(refusal);
			return;
		}
		if (values.tags === TAG_IDS.DOCTOR_VISIT_PLAN && doctorVisitBlockReasonText) {
			toast.error(doctorVisitBlockReasonText);
			return;
		}
		// A visit is marked only on the plan's own day: not ahead of it, and a
		// missed plan stays missed. (POB on a recorded visit is edited from the
		// visit details, not here.)
		if (
			isEditing &&
			values.tags === TAG_IDS.DOCTOR_VISIT_PLAN &&
			!isVisitAlreadyRecorded &&
			!isVisitDay(event?.startDate)
		) {
			toast.error(
				startOfDay(new Date(event?.startDate)) > startOfDay(new Date())
					? `This visit is planned for ${format(new Date(event.startDate), "d MMM")}. You can mark it on that day.`
					: "This visit's day has passed, so it can no longer be marked."
			);
			return;
		}
		// The distance isn't known until the doctor's addresses are in (8 s at most).
		if (needsDoctorPlaces && hasValidLocation && doctorPlaces === null) {
			toast.info("Checking the doctor's locations. Please press Update again in a moment.");
			return;
		}
		// NO SAVE WITH INCOMPLETE TEAM DATA. An event is shared with the owner's
		// managers from the employee list and role hierarchy; if either failed to
		// load, saving now would reach no manager and say nothing (Dharun Raj R,
		// 26 Sep 2026) and the visit title would lose its team name too. So load
		// them once more and ask for Save again. Leave (its share falls back to the
		// leave approver) and Travel Requests (not an Event) do not depend on it.
		// A team list that stays incomplete does not block a save that still
		// reaches a manager: `superiorUserIds` then holds the owner's leave
		// approver (see above). Only a save that would reach nobody is stopped.
		if (
			values.tags !== TAG_IDS.LEAVE &&
			values.tags !== TAG_IDS.TRAVEL_REQUEST &&
			!teamDataReady
		) {
			const loaded = await ensureTeamData();
			if (loaded) {
				toast.info("Your team list has just loaded. Please press Save again.");
				return;
			}
			if (!superiorUserIds.length) {
				toast.error(
					"Couldn't load your team list, so this can't reach your managers yet. Check your connection and press Save again."
				);
				return;
			}
		}
		try {
			const handler =
				submitHandlers[values.tags] ||
				submitHandlers.default;
			if (
				values.tags === TAG_IDS.HQ_TOUR_PLAN
			) {
				// One HQ Tour Plan per person per day, whatever the territory.
				const conflict =
					findOverlappingHqEvent({
						events: allEvents,
						startDate: values.startDate,
						endDate: values.endDate,
						allowedEmployeeIds: ownHqEmployeeIds,
						currentEventId:
							event?.erpName,
					});

				if (conflict) {
					toast.error(
						conflict.hqTerritory
							? `You already have an HQ Tour Plan for ${conflict.hqTerritory} on this date. Only one HQ Tour Plan per day is allowed.`
							: "You already have an HQ Tour Plan on this date. Only one HQ Tour Plan per day is allowed."
					);

					return;
				}
			}

			// A doctor can't be visited twice on the same day. Different doctors
			// on the same day, or the same doctor on different days, are fine.
			if (values.tags === TAG_IDS.DOCTOR_VISIT_PLAN) {
				const selectedDay = startOfDay(new Date(values.startDate)).getTime();
				const selectedDoctorIds = (
					Array.isArray(values.doctor) ? values.doctor : [values.doctor]
				)
					.map((d) => (typeof d === "object" ? d?.value : d))
					.filter(Boolean);

				const clash = events.find((ev) => {
					if (ev.tags !== TAG_IDS.DOCTOR_VISIT_PLAN) return false;
					if (event?.erpName && ev.erpName === event.erpName) return false;
					if (
						startOfDay(new Date(ev.startDate)).getTime() !== selectedDay
					)
						return false;
					const evDoctorIds = (
						Array.isArray(ev.doctor) ? ev.doctor : [ev.doctor]
					).filter(Boolean);
					return selectedDoctorIds.some((id) => evDoctorIds.includes(id));
				});

				if (clash) {
					toast.error(
						"A visit for this doctor is already planned on the selected day."
					);
					return;
				}
			}

			await handler(values);
		} catch (error) {
			console.error("Submit error:", error);

			// The next attempt from this form has to assume ERP may already hold
			// the document this one was creating.
			previousSubmitFailedRef.current = true;

			const message =
				error?.response?.errors?.[0]?.message ||
				error?.graphQLErrors?.[0]?.message ||
				error?.message ||
				"Something went wrong. Please try again.";

			toast.error(message);
		}
	};

	const editReadOnlyKeys = useMemo(() => {
		if (!isEditing) return [];
		return tagConfig.editReadOnly?.fields?.map(f => f.key) ?? [];
	}, [isEditing, tagConfig]);

	const isEditReadOnlyField = (key) =>
		isEditing && editReadOnlyKeys.includes(key);
	const enrichedEvent = useMemo(() => {
		if (!event) return null;

		return {
			...event,
			_employeeOptions: employeeOptions,
			_doctorOptions: doctorOptions,
		};
	}, [event, employeeOptions, doctorOptions]);
	const shouldHideDateGrid =
		isEditing && selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN;
	const isDoctorVisitWithoutLocation =
		isEditing &&
		selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
		!hasValidLocation;
	// A new plan is only worth sending once its one essential pick is made: a DR
	// Tour Plan with no doctor ran the per-doctor save loop over `[undefined]`
	// and hung the app, and an HQ Tour Plan with no HQ is not a plan. Editing is
	// left alone - the saved event already has them.
	const hasPick = (value) =>
		Array.isArray(value) ? value.some(Boolean) : Boolean(value);
	const isMissingRequiredPick =
		!isEditing &&
		((selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && (!hasPick(doctor) || !hasPick(hqTerritory))) ||
			(selectedTag === TAG_IDS.HQ_TOUR_PLAN && !hasPick(hqTerritory)) ||
			(selectedTag === TAG_IDS.OTHER &&
				(!otherType || !hasPick(hqTerritory) || (otherWorkNeedsDetails && !title?.trim()))));
	const isMissingMedicalCertificate = requiresMedical && !medicalAttachment;
	// Why Submit is off, said in words: a greyed button on its own leaves the
	// rep guessing which field is missing.
	const submitBlockedHint = isMutationPending
		? null
		: !isEditing && selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && !hasPick(hqTerritory)
		? "Pick the HQ to submit."
		: !isEditing && selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && !hasPick(doctor)
		? "Select at least one doctor to submit."
		: !isEditing && selectedTag === TAG_IDS.HQ_TOUR_PLAN && !hasPick(hqTerritory)
		? "Pick an HQ territory to submit."
		: !isEditing && selectedTag === TAG_IDS.OTHER && !otherType
		? "Choose the Other Work type to submit."
		: !isEditing && selectedTag === TAG_IDS.OTHER && !hasPick(hqTerritory)
		? "Pick the HQ to submit."
		: !isEditing && otherWorkNeedsDetails && !title?.trim()
		? `Add the ${otherType} title to submit.`
		: isMissingMedicalCertificate
		? "Attach the medical certificate to submit."
		: null;
	const isSubmitDisabled =
		isMutationPending || isMissingRequiredPick || isMissingMedicalCertificate;
	return (
		<>
		<Modal open={isOpen} onOpenChange={handleModalOpenChange}>
			<ModalTrigger asChild>{children}</ModalTrigger>

			{/* Header and the Cancel/Submit row stay put; only what sits between
			    them scrolls. The sheet itself must not scroll, or the buttons
			    ride up with a long doctor list and leave a gap under them. dvh,
			    not vh: on a phone vh counts the space behind the browser bar. */}
			<ModalContent className="flex flex-col overflow-hidden md:h-[min(52rem,calc(100dvh_-_48px))]">
				<ModalHeader className="shrink-0">
					<ModalTitle>{isEditing ? "Edit Event" : "Add Event"}</ModalTitle>
					{/* <ModalDescription /> */}
				</ModalHeader>

				<Form {...form} >
					<form
						id="event-form"
						onSubmit={form.handleSubmit(onSubmit, onInvalid)}
						className="-mx-1 grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain px-1 pb-1"
					>
						{/* ================= TAGS ================= */}
						{shouldShowTags && (
							<FormField
								control={form.control}
								name="tags"
								render={({ field }) => (
									<div className="flex flex-wrap gap-2">
										{availableTags.filter((tag) => {
											// HQ / DR Tour Plan / Other Work depend on whether the
											// user is a BE; offer none of them until that is known,
											// rather than showing a BE the HQ tag for a moment.
											if (
												tagRoleLoading &&
												(tag.id === TAG_IDS.HQ_TOUR_PLAN ||
													tag.id === TAG_IDS.DOCTOR_VISIT_PLAN ||
													tag.id === TAG_IDS.OTHER)
											) {
												return isEditing && tag.id === selectedTag;
											}
											if (tag.id === TAG_IDS.HQ_TOUR_PLAN) {
												return !shouldHideHqTourPlanTag;
											}
											// Other Work follows the DR Tour Plan rule: any day for
											// anyone with an HQ in their team, no HQ Tour Plan needed.
											if (
												tag.id === TAG_IDS.DOCTOR_VISIT_PLAN ||
												tag.id === TAG_IDS.OTHER
											) {
												return canUseDoctorVisitTag;
											}
											return true;
										}).map((tag) => {
											const blockedReason =
												tag.id === TAG_IDS.DOCTOR_VISIT_PLAN
													? doctorVisitBlockReasonText
													: null;
											return (
											<button
												key={tag.id}
												type="button"
												disabled={isEditing && tagConfig.ui?.lockTagOnEdit}
												aria-disabled={blockedReason ? true : undefined}
												title={blockedReason ?? undefined}
												onClick={() => {
													// Greyed, not disabled: a disabled button can't tell
													// the user why it won't open.
													if (blockedReason) {
														toast.info(blockedReason);
														return;
													}
													if (!isEditing && tag.id === TAG_IDS.LEAVE) {
														openLeaveSheet();
														return;
													}
													if (!isEditing && tag.id === TAG_IDS.OTHER) {
														openOtherSheet();
														return;
													}
													form.setValue("description", "");
													field.onChange(tag.id);
												}}
												className={`inline-flex min-h-11 items-center rounded-full px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${blockedReason
													? "border border-dashed border-slate-300 bg-slate-50 text-slate-400"
													: field.value === tag.id
													? "bg-primary text-white"
													: "bg-muted"
													} ${isEditing ? "cursor-default" : ""}`}
											>
												{tag.label}
											</button>
											);
										})}
									</div>
								)}
							/>
						)}
						{/* Leave can land here on its own (the first type offered, or
						    the fallback for someone with no HQ): point to its sheet. */}
						{!isEditing && selectedTag === TAG_IDS.LEAVE && (
							<button
								type="button"
								onClick={openLeaveSheet}
								className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border border-[#1a4fd6] bg-[#eaf0ff] px-4 text-left text-sm font-medium text-[#1b2559]"
							>
								Ask for leave in the new leave form
								<span className="shrink-0 text-[#1a4fd6]">Open</span>
							</button>
						)}
						{!isEditing && selectedTag === TAG_IDS.OTHER && (
							<button
								type="button"
								onClick={openOtherSheet}
								className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border border-[#1a4fd6] bg-[#eaf0ff] px-4 text-left text-sm font-medium text-[#1b2559]"
							>
								Plan other work in the new form
								<span className="shrink-0 text-[#1a4fd6]">Open</span>
							</button>
						)}
						{isEditing && tagConfig.editReadOnly?.fields?.length > 0 && (
							<div className="space-y-4">
								{tagConfig.editReadOnly.fields.map((field) => (
									<div key={field.key}>
										<p className="text-sm font-medium">{field.label}</p>
										<p className="text-sm text-muted-foreground">
											{resolveDisplayValueFromEvent({
												event: enrichedEvent,
												field,
											})}
										</p>
									</div>
								))}
							</div>
						)}

						{/* ================= TRAVEL REQUEST ================= */}
						{selectedTag === TAG_IDS.TRAVEL_REQUEST && (
							<>
								<FormField
									control={form.control}
									name="travelMode"
									render={({ field, fieldState }) => (
										<RHFFieldWrapper
											label="Travel Type"
											error={fieldState.error && "Choose Flight, Taxi or Hotel"}
										>
											<div className="flex flex-wrap gap-2">
												{TRAVEL_MODE_OPTIONS.map((option) => (
													<button
														key={option.value}
														type="button"
														onClick={() => {
															field.onChange(option.value);
															form.setValue("travelAttachment", undefined);
														}}
														className={`px-4 py-1 rounded-full ${field.value === option.value
															? "bg-primary text-white"
															: "bg-muted"
															}`}
													>
														{option.value}
													</button>
												))}
											</div>
										</RHFFieldWrapper>
									)}
								/>
								<div className="grid grid-cols-2 gap-3">
									{[
										{ name: "travelFrom", label: "Travel From" },
										{ name: "travelTo", label: "Travel To" },
									].map(({ name, label }) => (
										<FormField
											key={name}
											control={form.control}
											name={name}
											render={({ field, fieldState }) => (
												<RHFFieldWrapper
													label={label}
													error={fieldState.error && `${label} is required`}
												>
													<FormControl>
														<Input
															placeholder="City / place"
															{...field}
															value={field.value ?? ""}
														/>
													</FormControl>
												</RHFFieldWrapper>
											)}
										/>
									))}
								</div>
							</>
						)}

						{/* ================= LEAVE TYPE ================= */}
						{selectedTag === TAG_IDS.LEAVE && (
							<FormField
								control={form.control}
								name="leaveType"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label="Leave Type"
										error={fieldState.error?.message}
									>
										<LeaveTypeCards
											balance={leaveCardBalance}
											loading={leaveLoading}
											value={field.value}
											onChange={field.onChange}
											types={leaveTypesOffered}
											display={leaveCardDisplay}
										/>
										{onProbation && (
											<div className="mt-2 text-sm text-muted-foreground">
												On probation: 1 day of Probationary Leave a month, an unused day carries over, never more than 2. Days over the limit are filed as Leave Without Pay.
											</div>
										)}
										{!onProbation && field.value && leaveBalance?.[field.value] && (
											<div className="mt-2 space-y-1 text-sm text-muted-foreground">
												<div>
													{leaveBalance[field.value].isLeaveWithoutPay ? (
														"Leave Without Pay is always selectable."
													) : (
														<>
															Balance: {leaveBalance[field.value].available} /{" "}
															{leaveBalance[field.value].allocated}
														</>
													)}
												</div>
											</div>
										)}
									</RHFFieldWrapper>
								)}
							/>
						)}

						{/* ================= TITLE ================= */}
						{!tagConfig.hide?.includes("title") &&
							selectedTag !== TAG_IDS.OTHER && (
							<FormField
								control={form.control}
								name="title"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label={otherWorkNeedsDetails ? `${otherType} title` : "Title"}
										error={fieldState.error?.message}
									>
										<FormControl>
											<Input
												placeholder={
													otherWorkNeedsDetails
														? `Enter ${otherType.toLowerCase()} title`
														: "Enter title"
												}
												{...field}
											/>
										</FormControl>
									</RHFFieldWrapper>
								)}
							/>
						)}
						{/* ================= MEETING ================= */}
						{selectedTag === TAG_IDS.MEETING ? (
							<>
									<RHFDateTimeField
										control={form.control}
										form={form}
										name="startDate"
										label="Date"
										hideTime
									/>

									<div
										className={cn(
											"grid gap-3 grid-cols-1"
										)}
									>
										<FormField
											control={form.control}
											name="allDay"
											render={({ field }) => (
												<InlineCheckboxField
													label="All day"
													checked={field.value}
													onChange={field.onChange}
												/>
											)}
										/>
									</div>

									<div className="space-y-2">
										<div className="space-y-2">
											<p className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
												Meeting type
											</p>
											<div className="inline-flex rounded-md border border-input bg-background p-1">
												<button
													type="button"
													className={cn(
														"inline-flex items-center gap-2 rounded-sm px-4 py-2 text-sm font-medium transition",
														meetingMode === "physical"
															? "bg-primary text-primary-foreground"
															: "text-foreground hover:bg-muted"
													)}
													onClick={() => {
														setMeetingMode("physical");
														form.setValue("enableGoogleMeet", false, {
															shouldDirty: true,
															shouldValidate: false,
														});
													}}
												>
													<MapPin className="size-4" />
													Physical
												</button>
												<button
													type="button"
													className={cn(
														"inline-flex items-center gap-2 rounded-sm px-4 py-2 text-sm font-medium transition",
														meetingMode === "virtual"
															? "bg-primary text-primary-foreground"
															: "text-foreground hover:bg-muted"
													)}
													onClick={() => {
														setMeetingMode("virtual");
													}}
												>
													<Video className="size-4" />
													Virtual
												</button>
											</div>
										</div>
									</div>

									{meetingMode === "physical" && (
										<FormField
											control={form.control}
											name="meetingLocation"
											render={({ field, fieldState }) => (
												<RHFFieldWrapper
													label="Location / venue"
													error={fieldState.error?.message}
												>
													<FormControl>
														<Input
															placeholder="Enter meeting location"
															{...field}
															value={field.value ?? ""}
														/>
													</FormControl>
												</RHFFieldWrapper>
											)}
										/>
									)}

									{meetingMode === "virtual" && !isEditing && (
										<FormField
											control={form.control}
											name="enableGoogleMeet"
											render={({ field }) => (
												<div className="space-y-1">
													<InlineCheckboxField
														label="Enable Google Meet"
														checked={Boolean(field.value)}
														onChange={(checked) => {
															if (allDay && checked) {
																toast.error("All-day meetings cannot have Google Meet enabled.");
																field.onChange(false);
																return;
															}
															field.onChange(checked);
														}}
													/>
													{allDay && (
														<p className="text-xs text-red-600">
															All-day meetings cannot have Google Meet enabled
														</p>
													)}
												</div>
											)}
										/>
									)}

								{!allDay && (
									<div className="grid grid-cols-2 gap-3">
										<FormField
											control={form.control}
											name="startDate"
											render={({ field }) => (
												<RHFFieldWrapper label="Start Time">
													<TimePicker
														value={field.value}
														onChange={field.onChange}
														use24Hour={false}
													/>
												</RHFFieldWrapper>
											)}
										/>

										<FormField
											control={form.control}
											name="endDate"
											render={({ field }) => (
												<RHFFieldWrapper label="End Time">
													<TimePicker
														value={field.value}
														minTime={startDate}
														use24Hour={false}
														onChange={(date) => {
															endDateTouchedRef.current = true;
															field.onChange(date);
														}}
													/>
												</RHFFieldWrapper>
											)}
										/>
									</div>
								)}
							</>
						) : !shouldHideDateGrid && (
							<div
								className={`grid gap-3 ${(isFieldVisible("startDate") &&
									isFieldVisible("endDate")) ||
									selectedTag === TAG_IDS.TODO_LIST
									? "grid-cols-2"
									: "grid-cols-1"
									}`}
							>
								{isFieldVisible("startDate") &&
									!isEditReadOnlyField("startDate") && (
										<RHFDateTimeField
											control={form.control}
											form={form}
											name="startDate"
											label={getFieldLabel("startDate", "Date")}
											hideTime
											allowBackdate={BACKDATE_TYPE_BY_TAG[selectedTag] ?? false}
											/* Doctor Tour Plan restriction */
											minDate={
												(selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN ||
													selectedTag === TAG_IDS.OTHER) &&
												matchedHqEvent &&
												!canCreateDoctorVisitDirectly
													? startOfDay(new Date(matchedHqEvent.startDate))
													: undefined
											}

											maxDate={
												(selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN ||
													selectedTag === TAG_IDS.OTHER) &&
												matchedHqEvent &&
												!canCreateDoctorVisitDirectly
													? endOfDay(new Date(matchedHqEvent.endDate))
													: undefined
											}
											disabledDates={
												selectedTag === TAG_IDS.HQ_TOUR_PLAN ? disabledHqDates : []
											}
										/>
									)}

								{isFieldVisible("endDate") &&
									!isEditReadOnlyField("endDate") && (
									<RHFDateTimeField control={form.control} form={form} name="endDate" label={getFieldLabel("endDate", "End Date")} hideTime={tagConfig.dateOnly}
										onChange={(date) => {
											endDateTouchedRef.current = true;
											form.setValue("endDate", date);
										}}
									/>
								)}
								{selectedTag === TAG_IDS.LEAVE && leaveType && leaveDays > 0 && (
									<div
										className={cn(
											"col-span-full -mt-1 text-sm text-muted-foreground",
											hasInsufficientLeaveBalance && "text-destructive"
										)}
									>
										{probationSplit && probationSplit.lopDays > 0 ? (
											<>
												Over this month&apos;s Probationary Leave limit: {probationSplit.paidDays} day
												{probationSplit.paidDays === 1 ? "" : "s"} Probationary Leave + {probationSplit.lopDays} day
												{probationSplit.lopDays === 1 ? "" : "s"} Leave Without Pay, filed as {probationSplit.parts.length} leaves.
											</>
										) : (
											<>
												Leave request is for {leaveDays} day
												{leaveDays === 1 ? "" : "s"} of {leaveType === PROBATION_LEAVE_TYPE ? PROBATION_LEAVE_LABEL : leaveType}.
											</>
										)}
									</div>
								)}

								{selectedTag === TAG_IDS.TODO_LIST && (
									<FormField
										control={form.control}
										name="priority"
										render={({ field, fieldState }) => (
											<RHFFieldWrapper
												label="Priority"
												error={fieldState.error?.message}
											>
												<Select
													value={field.value}
													onValueChange={field.onChange}
												>
													<SelectTrigger>
														<SelectValue placeholder="Select priority" />
													</SelectTrigger>
													<SelectContent>
														{["High", "Medium", "Low"].map((p) => (
															<SelectItem key={p} value={p}>
																{p}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</RHFFieldWrapper>
										)}
									/>
								)}
						{selectedTag === TAG_IDS.TODO_LIST && isEditing && (
							<FormField
								control={form.control}
								name="status"
										render={({ field, fieldState }) => (
											<RHFFieldWrapper
												label="Status"
												error={fieldState.error?.message}
											>
												<Select
													value={field.value}
													onValueChange={field.onChange}
												>
													<SelectTrigger>
														<SelectValue placeholder="Select status" />
													</SelectTrigger>

													<SelectContent>
														{["Open", "Closed", "Cancelled"].map((status) => (
															<SelectItem key={status} value={status}>
																{status}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</RHFFieldWrapper>
										)}
									/>
								)}
							</div>
						)}
						{/* OTHER WORK reads Date -> HQ -> Type (-> title): its Type, HQ and
						    title come after the date grid; other tags keep the title above. */}
						{/* ================= HQ FOR OTHER WORK =================
						    Any HQ, for every user — see useAllHqs. */}
						{selectedTag === TAG_IDS.OTHER && (
							<FormField
								control={form.control}
								name="hqTerritory"
								render={() => (
									<RHFFieldWrapper label="HQ">
										<RHFHQCardSelector
											control={form.control}
											name="hqTerritory"
											options={allHqOptions}
										/>
									</RHFFieldWrapper>
								)}
							/>
						)}

						{/* ================= OTHER WORK TYPE ================= */}
						{selectedTag === TAG_IDS.OTHER && (
							<FormField
								control={form.control}
								name="otherType"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label="Type"
										error={fieldState.error?.message}
									>
										<div className="grid grid-cols-2 gap-3">
											{OTHER_WORK_TYPES.map((type) => {
												const Icon = OTHER_WORK_TYPE_ICONS[type];
												return (
													<Button
														key={type}
														type="button"
														variant={field.value === type ? "default" : "outline"}
														onClick={() => field.onChange(type)}
														className="h-auto flex items-center justify-center gap-2 rounded-xl py-4"
													>
														<Icon className="size-4" />
														{type}
													</Button>
												);
											})}
										</div>
									</RHFFieldWrapper>
								)}
							/>
						)}

						{/* ================= OTHER WORK TITLE ================= */}
						{!tagConfig.hide?.includes("title") &&
							selectedTag === TAG_IDS.OTHER && otherWorkNeedsDetails && (
							<FormField
								control={form.control}
								name="title"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label={otherWorkNeedsDetails ? `${otherType} title` : "Title"}
										error={fieldState.error?.message}
									>
										<FormControl>
											<Input
												placeholder={
													otherWorkNeedsDetails
														? `Enter ${otherType.toLowerCase()} title`
														: "Enter title"
												}
												{...field}
											/>
										</FormControl>
									</RHFFieldWrapper>
								)}
							/>
						)}
						{selectedTag === TAG_IDS.HQ_TOUR_PLAN && !isEditing && (
							<FormField
								control={form.control}
								name="shareEmployees"
								render={({ field }) => (
									<RHFFieldWrapper label="Shared With">
										<RHFComboboxField
											{...field}
											options={employeePickerOptions}
											multiple
											placeholder="Select employees"
											searchPlaceholder="Search employee"
											onSearch={handleEmployeeSearch}
											loading={employeeSearchLoading}
											filters={employeePickerFilters}
										/>
									</RHFFieldWrapper>
								)}
							/>
						)}
						{/* ================= HQ TERRITORY ================= */}
						{selectedTag === TAG_IDS.HQ_TOUR_PLAN &&
							!isEditReadOnlyField("hqTerritory") && (
								<FormField
									control={form.control}
									name="hqTerritory"
									render={({ field }) => (
										<RHFFieldWrapper label="HQ Territory">
											<RHFHQCardSelector
												control={form.control}
												name="hqTerritory"
												options={hqTerritoryOptions}
											// label="HQ"
											/>
										</RHFFieldWrapper>
									)}
								/>
							)}

						{/* ================= HQ FOR A DR TOUR PLAN =================
						    Picked here now, in place of a separate HQ Tour Plan. Only
						    shown when there is a choice — a BE's one HQ is set for them.
						    It narrows the doctor list and is saved on the visit. */}
						{selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
							!isEditing &&
							ownHqOptions.length > 1 && (
								<FormField
									control={form.control}
									name="hqTerritory"
									render={() => (
										<RHFFieldWrapper label="HQ">
											<RHFHQCardSelector
												control={form.control}
												name="hqTerritory"
												options={ownHqOptions}
											/>
										</RHFFieldWrapper>
									)}
								/>
							)}

						{/* ================= DOCTOR ================= */}
						{!tagConfig.hide?.includes("doctor") &&
							!isEditReadOnlyField("doctor") && (
								<FormField
									control={form.control}
									name="doctor"
									render={({ field }) => (
										<RHFFieldWrapper label="Doctor">
											{selectedTag == TAG_IDS.DOCTOR_VISIT_PLAN ? <RHFDoctorCardSelector
												value={field.value}
												onChange={field.onChange}
												options={territoryDoctors}
												loading={mappedDoctorsLoading}
												hqTerritory={hqTerritory}
												multiple={isDoctorMulti}
											/> :
												<RHFComboboxField
													{...field}
													options={doctorOptions}
													multiple={isDoctorMulti}
													placeholder="Select doctors"
													searchPlaceholder="Search doctor"
													onSearch={handleDoctorSearch}
													loading={doctorSearchLoading}
												/>}

										</RHFFieldWrapper>
									)}
								/>
							)}

						{/* ================= EMPLOYEES ================= */}
						{!tagConfig.hide?.includes("employees") &&
							(!tagConfig.employee?.autoSelectLoggedIn ||
								tagConfig.employee?.multiselect) && (
								<FormField
									control={form.control}
									name="employees"

									render={({ field }) => (
										<RHFFieldWrapper label={"Employees"}>
											<RHFComboboxField {...field} options={employeePickerOptions} multiple={isMulti} placeholder="Select employees" searchPlaceholder="Search employee"
												onSearch={handleEmployeeSearch}
												loading={employeeSearchLoading}
												filters={employeePickerFilters}
											/>
										</RHFFieldWrapper>
									)}
								/>
							)}
						{selectedTag === TAG_IDS.MEETING && isEditing && meetingAttendanceEmployees.length > 0 && (
							<FormField
								control={form.control}
								name="meetingAttendance"
								render={({ field }) => {
									const attendanceValues = Array.isArray(field.value) ? field.value : [];
									const attendanceMap = new Map(
										attendanceValues
											.filter((entry) => entry?.employeeId)
											.map((entry) => [String(entry.employeeId), entry.attending ?? ""])
									);

									const updateAttendance = (employeeId, attendingValue) => {
										const nextValue = meetingAttendanceEmployees.map((participant) => ({
											employeeId: participant.id,
											attending:
												String(participant.id) === String(employeeId)
													? attendingValue
													: attendanceMap.get(String(participant.id)) ?? "",
										}));
										field.onChange(nextValue);
									};

									return (
										<RHFFieldWrapper label="Attendance">
											<div className="space-y-2 rounded-md border p-3">
												{meetingAttendanceEmployees.map((participant) => (
													<div
														key={participant.id}
														className="flex items-center justify-between gap-3"
													>
														<div className="min-w-0">
															<p className="truncate text-sm font-medium">
																{participant.name}
															</p>
														</div>
														<Select
															value={attendanceMap.get(String(participant.id)) ?? ""}
															onValueChange={(value) =>
																updateAttendance(participant.id, value)
															}
														>
															<SelectTrigger className="w-[140px]">
																<SelectValue placeholder="Mark" />
															</SelectTrigger>
															<SelectContent>
																<SelectItem value="Yes">Present</SelectItem>
																<SelectItem value="No">Absent</SelectItem>
																<SelectItem value="Maybe">Maybe</SelectItem>
															</SelectContent>
														</Select>
													</div>
												))}
											</div>
										</RHFFieldWrapper>
									);
								}}
							/>
						)}
						{/* ================= Allocated ================= */}
						{!tagConfig.hide?.includes("allocated_to") &&
							(!tagConfig.employee?.autoSelectLoggedIn ||
								tagConfig.employee?.multiselect) && (
								<FormField
									control={form.control}
									name="allocated_to"

									render={({ field }) => (
										<RHFFieldWrapper label={"Assigned To"}>
											<RHFComboboxField {...field} options={employeePickerOptions} multiple={isMulti} placeholder="Select employees" searchPlaceholder="Search employee"
												onSearch={handleEmployeeSearch}
												loading={employeeSearchLoading}
												filters={employeePickerFilters}
											/>
										</RHFFieldWrapper>
									)}
								/>
							)}

						{/* ================= ASSIGNED TO ================= */}
						{selectedTag === TAG_IDS.TODO_LIST && (
							<FormField
								control={form.control}
								name="assignedTo"
								render={({ field }) => (
									<RHFFieldWrapper label="Visible To">
										<RHFComboboxField {...field} options={employeePickerOptions} multiple placeholder="Select employees" searchPlaceholder="Search employee"
											onSearch={handleEmployeeSearch}
											loading={employeeSearchLoading}
											filters={employeePickerFilters}
										/>
									</RHFFieldWrapper>
								)}
							/>
						)}
						{/* ================= HALF DAY ================= */}
						{selectedTag === TAG_IDS.LEAVE && isHeadOfficeUser && (
							<FormField
								control={form.control}
								name="leavePeriod"
								render={({ field }) => (
									<InlineCheckboxField
										label="Half Day"
										checked={field.value === "Half"}
										onChange={(checked) =>
											field.onChange(checked ? "Half" : "Full")
										}
									/>
								)}
							/>
						)}
						

						{selectedTag === TAG_IDS.LEAVE && isHeadOfficeUser && leavePeriod === "Half" && (
							<FormField
								control={form.control}
								name="halfDayPosition"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label="Which half day"
										error={fieldState.error?.message}
									>
										<Select
											value={field.value ?? "FIRST_DAY"}
											onValueChange={field.onChange}
										>
											<SelectTrigger>
												<SelectValue placeholder="Select half day" />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="FIRST_DAY">
													First day — second half
												</SelectItem>
												<SelectItem value="LAST_DAY">
													Last day — first half
												</SelectItem>
											</SelectContent>
										</Select>
									</RHFFieldWrapper>
								)}
							/>
						)}

						{/* ================= TRAVEL BOOKING PROOF ================= */}
						{selectedTag === TAG_IDS.TRAVEL_REQUEST && travelMode && (
							<FormField
								control={form.control}
								name="travelAttachment"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label={`${TRAVEL_MODE_OPTIONS.find((o) => o.value === travelMode)?.attachmentLabel}${isTravelAttachmentRequired(travelMode) ? "" : " (optional)"}`}
										error={fieldState.error?.message}
									>
										<Input
											type="file"
											accept="image/*,application/pdf"
											onChange={(e) =>
												field.onChange(e.target.files?.[0])
											}
										/>
										{typeof field.value === "string" && field.value ? (
											<a
												href={new URL(field.value, AUTH_CONFIG.erpUrl ?? window.location.href).href}
												target="_blank"
												rel="noreferrer"
												className="mt-2 text-sm text-blue-600 underline break-all"
											>
												Current attachment
											</a>
										) : null}
									</RHFFieldWrapper>
								)}
							/>
						)}
						{/* ================= MEDICAL ATTACHMENT ================= */}
						{selectedTag === TAG_IDS.LEAVE && requiresMedical && (
							<FormField
								control={form.control}
								name="medicalAttachment"
								render={({ field, fieldState }) => (
									<RHFFieldWrapper
										label="Medical Certificate"
										error={fieldState.error?.message}
									>
										<Input
											type="file"
											onChange={(e) =>
												field.onChange(e.target.files?.[0])
											}
										/>
										{typeof field.value === "string" && field.value ? (
											<a
												href={field.value}
												target="_blank"
												rel="noreferrer"
												className="mt-2 text-sm text-blue-600 underline break-all"
											>
												Current attachment
											</a>
										) : null}
									</RHFFieldWrapper>
								)}
							/>
						)}
						{/* ================= LOCATION ================= */}
						{isEditing && selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && (
							<div>
								<p className="text-sm font-medium">
									Location
								</p>
								<p className="text-sm text-muted-foreground">
									{currentLatitude && currentLongitude
										? `${currentLatitude}, ${currentLongitude}${locationAccuracyM != null ? ` (±${locationAccuracyM} m)` : ""}`
										: isResolvingLocation
											? "Getting a GPS fix..."
											: "Location not captured"}
								</p>
							</div>
						)}
						{measuredPlace?.name && (
							<div>
								<p className="text-sm font-medium">
									Doctor Location
								</p>
								<p className="text-sm text-muted-foreground">
									{measuredPlace.name} ({measuredPlace.type})
								</p>
								<p className="text-sm text-muted-foreground">
									{measuredPlace.lat}, {measuredPlace.lng}
								</p>
							</div>
						)}
						{isEditing && selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && (
							<div className="mt-2 space-y-1">
								<p className="text-sm font-medium">Distance</p>

								<p className="text-sm text-muted-foreground">
									{distanceKm !== null
										? distanceKm.toFixed(3) + " km"
										: hasValidLocation && doctorPlaces === null
											? "Checking the doctor's locations..."
											: "Capture location to calculate distance"}
								</p>

								{distanceKm !== null && distanceKm <= 0.5 && (
									<p className="text-sm text-green-600 font-medium">
										Within 500 meters — Normal Visit
									</p>
								)}

								{distanceKm !== null && distanceKm > 0.5 && (
									<p className="text-sm text-red-600 font-medium">
										Outside 500 meters — Force Visit Required
									</p>
								)}
							</div>
						)}
						{/* Visibility follows the persisted forceVisit flag, not just the
						    distance check that ran this session: a visit saved as a force
						    visit whose location is missing would otherwise hide a field
						    that submit now requires. */}
						{isEditing &&
							selectedTag == TAG_IDS.DOCTOR_VISIT_PLAN &&
							(showReason || isForceVisitSelected) && (
							<div className="mt-2 space-y-1">
								<FormField
									control={form.control}
									name="custom_force_visit_reason"
									render={({ field, fieldState }) => (
										<RHFFieldWrapper
											label={
												isForceVisitSelected
													? "Force Visit Reason *"
													: "Force Visit Reason"
											}
											error={fieldState.error?.message}
										>
											{/* `content` is not a textarea prop — it left the field
											    uncontrolled, so a saved reason never showed on reopen. */}
											<Textarea
												value={field.value ?? ""}
												onChange={field.onChange}
												placeholder="Why was this visit made outside the doctor's location?"
											/>
											{isForceVisitSelected && (
												<p className="text-xs text-muted-foreground">
													This visit is outside 500 m of the doctor, so a reason
													is required.
												</p>
											)}
										</RHFFieldWrapper>
									)}
								/>
							</div>
						)}

						{/* ================= POB QUESTION ================= */}
						{isEditing &&
							selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN && (
								<>
									<FormField
										control={form.control}
										name="pob_given"
										render={({ field }) => (
											<RHFFieldWrapper label="Is POB Given ?">
												<div className="flex gap-6">
													<label className="flex items-center gap-2">
														<input
															type="radio"
															value="1"
															checked={Number(field.value) === 1}
															onChange={() => field.onChange(1)}
														/>
														<span>Yes</span>
													</label>

													<label className="flex items-center gap-2">
														<input
															type="radio"
															value="0"
															checked={Number(field.value) === 0}
															onChange={() => field.onChange(0)}
														/>
														<span>No</span>
													</label>
												</div>
											</RHFFieldWrapper>
										)}
									/>
								</>
							)}
						{/* ================= CUSTOMER ================= */}
						{isEditing &&
							selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
							Number(pobGiven) === 1 && (
								<FormField
									control={form.control}
									name="customer"
									render={({ field }) => (
										<RHFFieldWrapper label="Customer">
											<RHFComboboxField
												{...field}
												options={customerOptions}
												multiple={false}
												placeholder="Select Customer"
												searchPlaceholder="Search customer"
											/>
										</RHFFieldWrapper>
									)}
								/>
							)}
						{/* ================= POB ================= */}
						{isEditing &&
							selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
							Number(pobGiven) === 1 &&
							customer && (
								<div className="space-y-4">
									<h4 className="font-medium">POB Details</h4>

									{/* An empty item dropdown is indistinguishable from a broken
									    search, so name the cause: no department resolved means
									    nothing can ever match. */}
									{!hasResolvedDepartment && (
										<p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
											No product department is mapped to your role profile, so no
											items can be listed. Ask MIS to map a department to it.
										</p>
									)}

									{/* ✅ HEADER (ONLY ONCE)
									    Column headers only read as headers next to their columns;
									    the row stacks on a phone, so each field carries its own. */}
									<div className="hidden gap-3 text-sm font-medium text-muted-foreground sm:grid sm:grid-cols-[1fr_100px_120px_40px]">
										<span>Item</span>
										<span>Qty</span>
										<span>Amount</span>
										<span></span>
									</div>

									{/* ✅ ROWS
									    Four fixed columns need ~330px — more than a phone dialog
									    has — which squeezed the item picker down to an unusable
									    sliver. Stacked below sm, original grid from sm up. */}
									{(pobItems ?? []).map((row, index) => (
										<div
											key={index}
											className="grid grid-cols-1 gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_100px_120px_40px] sm:items-end sm:gap-3 sm:rounded-none sm:border-0 sm:p-0"
										>
											{/* Item */}
											<div className="min-w-0">
												<span className="mb-1 block text-xs text-muted-foreground sm:hidden">
													Item
												</span>
												<RHFComboboxField
													name={`fsl_doctor_item.${index}.item__name`}
													options={getAvailableItems(
														itemOptions,
														pobItems,
														row.item__name
													)}
													tagsDisplay={false}
													multiple={false}
													placeholder="Select Item"
													searchPlaceholder="Search item by name or code"
												/>
											</div>

											{/* Qty / Amount / Remove: one row on mobile, three grid
											    cells from sm up (`contents` drops this wrapper). */}
											<div className="flex items-end gap-2 sm:contents">
												<div className="w-20 sm:w-auto">
													<span className="mb-1 block text-xs text-muted-foreground sm:hidden">
														Qty
													</span>
													<Input
														type="number"
														min={1}
														inputMode="numeric"
														value={row.qty}
														onChange={(e) => {
															// Clearing the field yields NaN, which then fails
															// validation on a value the user cannot see.
															const parsed = Number(e.target.value);
															const qty =
																Number.isFinite(parsed) && parsed > 0
																	? parsed
																	: 1;
															updatePobRow(form, index, { qty });
														}}
													/>
												</div>

												<div className="min-w-0 flex-1 sm:w-auto sm:flex-none">
													<span className="mb-1 block text-xs text-muted-foreground sm:hidden">
														Amount
													</span>
													<Input value={row.amount} disabled />
												</div>

												{/* Remove */}
												<Button
													type="button"
													variant="ghost"
													size="icon"
													className="shrink-0"
													aria-label="Remove item"
													onClick={() => {
														const items = [...form.getValues("fsl_doctor_item")];
														items.splice(index, 1);
														form.setValue("fsl_doctor_item", items, {
															shouldDirty: true,
														});
													}}
												>
													✕
												</Button>
											</div>
										</div>
									))}

									{/* Add Item */}
									<Button
										type="button"
										onClick={() => {
											const items = form.getValues("fsl_doctor_item") ?? [];
											form.setValue(
												"fsl_doctor_item",
												[...items, { item__name: "", qty: 1, rate: 0, amount: 0 }],
												{ shouldDirty: true }
											);

											// The new row lands at the bottom, exactly where an open
											// soft keyboard sits: drop the keyboard and scroll the row
											// into view instead of leaving the user staring at keys.
											document.activeElement?.blur?.();
											requestAnimationFrame(() => {
												pobRowsEndRef.current?.scrollIntoView({
													block: "nearest",
												});
											});
										}}
									>
										+ Add Item
									</Button>
									<div ref={pobRowsEndRef} aria-hidden="true" />

									<PobAttachments
										quotationName={event?.reference_docname || null}
										changes={pobFileChanges}
										onChange={setPobFileChanges}
										disabled={form.formState.isSubmitting}
									/>
								</div>
							)}
						{/* ================= Notes ================= */}
						{isEditing &&
							selectedTag === TAG_IDS.DOCTOR_VISIT_PLAN &&
							doctorDetails?.doctorId && (
								<DoctorNotesSection
									doctorId={doctorDetails.doctorId}
									notes={doctorDetails.doctorNotes}
									setDoctorOptions={setDoctorOptions}
								/>
							)}
						{/* ================= DESCRIPTION ================= */}
						{!tagConfig.hide?.includes("description") &&
							(selectedTag !== TAG_IDS.OTHER || otherWorkNeedsDetails) && (
							<FormField
								control={form.control}
								name="description"
								render={({ field }) => (
									<RHFFieldWrapper label={tagConfig.labels?.description ?? "Description"}>
										<Tiptap
											key={selectedTag}
											content={field.value}
											onChange={field.onChange}
										/>
									</RHFFieldWrapper>
								)}
							/>
						)}
						{selectedTag === TAG_IDS.TODO_LIST && event?.erpName && (
							<ErrorBoundary>
								<TodoComments todoName={event.erpName} />
							</ErrorBoundary>
						)}
					</form>
				</Form>

				<div className="shrink-0 border-t pt-3 pb-[env(safe-area-inset-bottom)]">
					{submitBlockedHint ? (
						<p
							role="status"
							className="mb-2 flex items-center gap-1.5 text-xs text-amber-700"
						>
							<CircleAlert className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
							{submitBlockedHint}
						</p>
					) : null}
					<div className="flex justify-end">
					<FormFooter
						isEditing={isEditing}
						disabled={isSubmitDisabled}
						showCaptureLocation={shouldShowRequestLocation}
						showSubmit={!isDoctorVisitWithoutLocation}
						onCaptureLocation={() => handleRequestLocation("button")}
						isResolvingLocation={isResolvingLocation}
						onSubmit={form.handleSubmit(onSubmit, onInvalid)}
					/>
					</div>
				</div>
			</ModalContent>
		</Modal>
		<LeaveHost
			open={!!leaveSheetDay}
			onOpenChange={(open) => !open && setLeaveSheetDay(null)}
			date={leaveSheetDay}
		/>
		<OtherWorkHost
			open={!!otherSheetDay}
			onOpenChange={(open) => !open && setOtherSheetDay(null)}
			date={otherSheetDay}
		/>
		</>
	);
}
