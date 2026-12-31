import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createLead = createAction({
  auth: housecallProAuth,
  name: "create_lead",
  classification: 'WRITE',
  displayName: "Create Lead",
  description: "Creates a lead for an existing customer.",
  audience: 'both',
  aiMetadata: { description: "Create a new sales lead in Housecall Pro, tied to an existing customer via customer_id. Not idempotent: repeated calls create duplicate leads for the same customer. Optional contact, lead-source, tag, address (one), and assigned-employee (one ID) fields can be supplied; use the convert-lead action afterward to turn a lead into an estimate or job.", idempotent: false },
  props: {
    customer_id: Property.ShortText({
      displayName: "Customer ID",
      description: "ID of the customer, e.g. from a Get Customers step.",
      required: true,
    }),
    customer: Property.Object({
      displayName: "Customer Fields",
      description: "Extra customer fields to send, as key-value pairs.",
      required: false,
      advanced: true,
    }),
    first_name: Property.ShortText({
      displayName: "First Name",
      required: false,
      width: "half",
    }),
    last_name: Property.ShortText({
      displayName: "Last Name",
      required: false,
      width: "half",
    }),
    email: Property.ShortText({
      displayName: "Email",
      required: false,
      width: "half",
      placeholder: "jane@example.com",
    }),
    notifications_enabled: Property.Checkbox({
      displayName: "Notifications",
      description: "Unticked turns this customer's notifications off.",
      required: false,
    }),
    mobile_number: Property.ShortText({
      displayName: "Mobile Number",
      required: false,
      width: "half",
      placeholder: "+15551234567",
    }),
    home_number: Property.ShortText({
      displayName: "Home Number",
      required: false,
      width: "half",
      placeholder: "+15551234567",
    }),
    work_number: Property.ShortText({
      displayName: "Work Number",
      required: false,
      width: "half",
      placeholder: "+15551234567",
    }),
    lead_source: Property.ShortText({
      displayName: "Lead Source",
      required: false,
      placeholder: "Google",
    }),
    notes: Property.LongText({
      displayName: "Notes",
      required: false,
    }),
    tags: Property.Array({
      displayName: "Tags",
      required: false,
      description: "Tag names to add.",
    }),
    addresses: Property.Array({
      displayName: "Addresses",
      required: false,
      description: "An object with street, city, state and zip. A lead takes one address, so only the first is sent.",
    }),
    assigned_employees: Property.Array({
      displayName: "Assigned Employees",
      required: false,
      description: "ID of the employee. A lead takes one employee, so only the first is sent.",
    }),
  },
  propertyGroups: [
    { key: "customer", display: "section", label: "Customer", icon: "users", props: ["customer_id"] },
    { key: "name", display: "section", label: "Name", icon: "user", props: ["first_name", "last_name"] },
    { key: "contact", display: "section", label: "Contact", icon: "send", props: ["email", "mobile_number", "home_number", "work_number"] },
    { key: "details", display: "section", label: "Details", icon: "text", props: ["lead_source", "notes", "tags", "assigned_employees", "addresses", "notifications_enabled"] },
  ],
  async run({ auth, propsValue }) {
    const leadData: Record<string, any> = {};

    if (propsValue['customer_id']) {
      leadData['customer_id'] = propsValue['customer_id'];
    }
    if (propsValue['customer']) {
      leadData['customer'] = propsValue['customer'];
    }
    if (propsValue['first_name']) {
      leadData['first_name'] = propsValue['first_name'];
    }
    if (propsValue['last_name']) {
      leadData['last_name'] = propsValue['last_name'];
    }
    if (propsValue['email']) {
      leadData['email'] = propsValue['email'];
    }
    if (propsValue['notifications_enabled'] !== undefined) {
      leadData['notifications_enabled'] = propsValue['notifications_enabled'];
    }
    if (propsValue['mobile_number']) {
      leadData['mobile_number'] = propsValue['mobile_number'];
    }
    if (propsValue['home_number']) {
      leadData['home_number'] = propsValue['home_number'];
    }
    if (propsValue['work_number']) {
      leadData['work_number'] = propsValue['work_number'];
    }
    if (propsValue['lead_source']) {
      leadData['lead_source'] = propsValue['lead_source'];
    }
    if (propsValue['notes']) {
      leadData['note'] = propsValue['notes'];
    }
    if (propsValue['tags'] && propsValue['tags'].length > 0) {
      leadData['tags'] = propsValue['tags'];
    }
    const address = propsValue['addresses']?.find(isObject);
    if (address) {
      leadData['address'] = address;
    }
    const assignedEmployeeId = propsValue['assigned_employees']?.map(employeeIdOf).find((id) => id !== '');
    if (assignedEmployeeId) {
      leadData['assigned_employee_id'] = assignedEmployeeId;
    }

    const response = await makeHousecallProRequest(
      auth,
      '/leads',
      HttpMethod.POST,
      leadData
    );

    return response.body;
  },
});

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function employeeIdOf(employee: unknown): string {
  const id = isObject(employee) && 'id' in employee ? employee.id : employee;
  return typeof id === 'string' ? id.trim() : '';
}
