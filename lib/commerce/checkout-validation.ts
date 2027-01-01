export type FulfillmentMethod =
  | "shipping"
  | "pickup";

export interface CheckoutContact {
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
}

export interface CheckoutShippingAddress {
  address1: string;
  address2: string;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
}

export interface CheckoutDetails {
  contact: CheckoutContact;
  fulfillment: FulfillmentMethod;
  shipping_address:
    | CheckoutShippingAddress
    | null;
}

export type CheckoutErrors =
  Record<string, string>;

export type CheckoutValidationResult =
  | {
      success: true;
      data: CheckoutDetails;
    }
  | {
      success: false;
      errors: CheckoutErrors;
    };

export const US_STATES = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
] as const;

const STATE_CODES = new Set<string>(
  US_STATES.map((state) => state.code)
);

function isRecord(
  value: unknown
): value is Record<string, unknown> {

  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function cleanText(value: unknown): string {

  return typeof value === "string"
    ? value.trim()
    : "";
}

function validText(
  value: string,
  min: number,
  max: number
): boolean {

  return (
    value.length >= min &&
    value.length <= max &&
    !/[\u0000-\u001F\u007F]/.test(value)
  );
}

function validEmail(email: string): boolean {

  return (
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function validPhone(phone: string): boolean {

  if (
    phone.length > 40 ||
    !/^\+?[0-9().\s-]+$/.test(phone)
  ) {
    return false;
  }

  const digits =
    phone.replace(/\D/g, "");

  return (
    digits.length >= 7 &&
    digits.length <= 15
  );
}

function validPostalCode(
  postalCode: string
): boolean {

  return /^[0-9]{5}(-[0-9]{4})?$/.test(
    postalCode
  );
}

export function validateCheckoutDetails(

  input: unknown,

  options: {
    localPickupEnabled: boolean;
  }

): CheckoutValidationResult {

  const errors: CheckoutErrors = {};

  if (!isRecord(input)) {

    return {
      success: false,
      errors: {
        checkout: "Invalid checkout information.",
      },
    };
  }

  const fulfillment =
    input.fulfillment;

  if (
    fulfillment !== "shipping" &&
    fulfillment !== "pickup"
  ) {

    return {
      success: false,
      errors: {
        fulfillment:
          "Select a fulfillment method.",
      },
    };
  }

  if (
    fulfillment === "pickup" &&
    !options.localPickupEnabled
  ) {

    errors.fulfillment =
      "Local pickup is currently unavailable.";
  }

  // CONTACT INFORMATION

  const contactInput =
    isRecord(input.contact)
      ? input.contact
      : {};

  const contact: CheckoutContact = {

    email:
      cleanText(contactInput.email)
        .toLowerCase(),

    first_name:
      cleanText(contactInput.first_name),

    last_name:
      cleanText(contactInput.last_name),

    phone:
      cleanText(contactInput.phone),

  };

  if (!validEmail(contact.email)) {

    errors["contact.email"] =
      "Enter a valid email address.";
  }

  if (!validText(
    contact.first_name,
    1,
    100
  )) {

    errors["contact.first_name"] =
      "Enter your first name.";
  }

  if (!validText(
    contact.last_name,
    1,
    100
  )) {

    errors["contact.last_name"] =
      "Enter your last name.";
  }

  if (!validPhone(contact.phone)) {

    errors["contact.phone"] =
      "Enter a valid phone number.";
  }

  // SHIPPING INFORMATION

  let shippingAddress:
    CheckoutShippingAddress | null = null;

  if (fulfillment === "shipping") {

    const addressInput =
      isRecord(input.shipping_address)
        ? input.shipping_address
        : {};

    const address1 =
      cleanText(addressInput.address1);

    const address2 =
      cleanText(addressInput.address2);

    const city =
      cleanText(addressInput.city);

    const state =
      cleanText(addressInput.state)
        .toUpperCase();

    const postalCode =
      cleanText(addressInput.postal_code);

    const country =
      cleanText(addressInput.country)
        .toUpperCase();

    if (!validText(address1, 1, 200)) {

      errors["shipping_address.address1"] =
        "Enter your street address.";
    }

    if (!validText(address2, 0, 200)) {

      errors["shipping_address.address2"] =
        "Enter a valid apartment or suite.";
    }

    if (!validText(city, 1, 100)) {

      errors["shipping_address.city"] =
        "Enter your city.";
    }

    if (!STATE_CODES.has(state)) {

      errors["shipping_address.state"] =
        "Select your state.";
    }

    if (!validPostalCode(postalCode)) {

      errors["shipping_address.postal_code"] =
        "Enter a valid ZIP code.";
    }

    if (country !== "US") {

      errors["shipping_address.country"] =
        "Only United States addresses are supported.";
    }

    shippingAddress = {

      address1,

      address2,

      city,

      state,

      postal_code: postalCode,

      country: "US",

    };

  }

  // RETURN VALIDATED INFORMATION

  if (Object.keys(errors).length > 0) {

    return {

      success: false,

      errors,

    };
  }

  return {

    success: true,

    data: {

      contact,

      fulfillment,

      shipping_address: shippingAddress,

    },

  };
}
