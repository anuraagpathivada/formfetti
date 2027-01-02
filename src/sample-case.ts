// The sample case type (owner 2026-12-31: Formfetti is for one Pega developer first): a made-up motor claim to redesign
// and click through before there is a Pega connection. Its screens are built by the function the recorder uses, so they
// look and behave like recorded ones. `sample` on the flow keeps it out of Pega: nothing to record, publish or set up.
// Pure module, tested in sample-case.test.ts.
import { addStage, addStep, createFlow, createStage, createStep, designFromFields } from './flow.ts';
import type { CaseFlow, StepKind } from './flow.ts';
import type { PegaField } from './pega.ts';
import type { Design } from './studio.ts';

export const SAMPLE_NAME = 'Motor claim (sample)';
/** Not a class of any Pega application. */
export const SAMPLE_CLASS = 'Sample-Claims-Work-MotorClaim';
/** The kit the sample starts on: not the look the screens already have, and one that passes every check. */
export const SAMPLE_KIT = 'kit-paper';

type FieldPatch = Partial<Omit<PegaField, 'property' | 'label' | 'kind'>>;
const field = (property: string, label: string, kind: PegaField['kind'], patch: FieldPatch = {}): PegaField => ({ property, label, kind, required: false, options: [], ...patch });
const must = { required: true };

interface SampleStep { stage: string; name: string; kind: StepKind; view: string; fields: PegaField[] }
export const SAMPLE_STEPS: readonly SampleStep[] = [
  { stage: 'Report', name: 'Report the incident', kind: 'create', view: 'ReportIncident', fields: [
    field('PolicyNumber', 'Policy number', 'input', { ...must, helper: 'On your policy document, such as MC-204518' }),
    field('IncidentDate', 'Date of the incident', 'date', { ...must, type: 'Date' }),
    field('IncidentType', 'What happened', 'select', { ...must, options: ['Collision', 'Theft', 'Fire', 'Weather', 'Vandalism'] }),
    field('IncidentLocation', 'Where it happened', 'input'),
    field('AnyoneInjured', 'Was anyone injured?', 'radio', { ...must, options: ['Yes', 'No'] }),
    field('InjuryDetails', 'Who was injured, and how', 'textarea', { rules: { visible: { match: 'all', when: [{ property: 'AnyoneInjured', op: 'is', value: 'Yes' }] } } }),
    field('IncidentDescription', 'Describe the incident', 'textarea', must),
  ] },
  { stage: 'Report', name: 'Add contact details', kind: 'assignment', view: 'ContactDetails', fields: [
    field('ContactName', 'Full name', 'input', must),
    field('ContactPhone', 'Phone number', 'input', { ...must, type: 'Phone' }),
    field('ContactEmail', 'Email address', 'input', { ...must, type: 'Email' }),
    field('PreferredContact', 'How should we contact you?', 'radio', { options: ['Phone', 'Email', 'Text message'] }),
  ] },
  { stage: 'Assess', name: 'Check the cover', kind: 'assignment', view: 'CheckCover', fields: [
    field('PolicyHolder', 'Policy holder', 'input', { readOnly: true }),
    field('CoverType', 'Type of cover', 'select', { ...must, options: ['Comprehensive', 'Third party, fire and theft', 'Third party only'] }),
    field('CoverConfirmed', 'The policy covers this incident', 'checkbox'),
    field('CoverNotes', 'Notes', 'textarea'),
  ] },
  { stage: 'Assess', name: 'Assess the damage', kind: 'assignment', view: 'AssessDamage', fields: [
    field('VehicleRegistration', 'Vehicle registration', 'input', must),
    field('DamageSeverity', 'Damage severity', 'radio', { ...must, options: ['Minor', 'Moderate', 'Severe', 'Write-off'] }),
    field('PartsCost', 'Parts', 'input', { ...must, type: 'Currency' }),
    field('LabourCost', 'Labour', 'input', { ...must, type: 'Currency' }),
    field('RepairDays', 'Days to repair', 'input', { type: 'Integer' }),
    field('InspectionNotes', 'Inspection notes', 'textarea'),
  ] },
  { stage: 'Decide', name: 'Approve the claim', kind: 'approval', view: 'ApproveClaim', fields: [
    field('EstimateTotal', 'Repair estimate', 'input', { type: 'Currency', readOnly: true }),
    field('PolicyExcess', 'Policy excess', 'input', { type: 'Currency', readOnly: true }),
    field('ApprovedAmount', 'Approved amount', 'input', { ...must, type: 'Currency' }),
    field('DecisionReason', 'Reason for the decision', 'textarea', must),
  ] },
  { stage: 'Settle', name: 'Arrange the payment', kind: 'assignment', view: 'ArrangePayment', fields: [
    field('PayTo', 'Pay to', 'radio', { ...must, options: ['Customer', 'Repair garage'] }),
    field('AccountName', 'Name on the account', 'input', must),
    field('PaymentDate', 'Payment date', 'date', { ...must, type: 'Date' }),
    field('PaymentReference', 'Payment reference', 'input'),
  ] },
];

/** The sample flow; `keep` stores a step's screen and returns its id. */
export function buildSample(name: string, keep: (design: Design) => string): CaseFlow {
  let flow: CaseFlow = { ...createFlow(name, SAMPLE_CLASS), stages: [], sample: true };
  for (const step of SAMPLE_STEPS) {
    if (flow.stages.at(-1)?.name !== step.stage) flow = addStage(flow, createStage(step.stage));
    const designId = keep({ ...designFromFields(step.name, step.fields, name), sample: true });
    flow = addStep(flow, flow.stages.at(-1)!.id, createStep(step.name, step.kind, designId, step.view, step.view));
  }
  return flow;
}

/** First start: nothing made, nothing connected. A shared link, a scripted browser or a team space never gets it. */
export const sampleDue = (at: { firstVisit: boolean; designs: number; flows: number; connected: boolean; space: boolean }) =>
  at.firstVisit && !at.designs && !at.flows && !at.connected && !at.space;
