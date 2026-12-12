import type { Gender } from "../../types/domain";

/** Synthetic demo profile; no contact number or address is sourced from a person. */
export function mockApplicantProfile(index: number, barangayName: string) {
  return {
    contactNumber: `0900${String(index + 1).padStart(7, "0")}`,
    birthdate: `${1960 + (index % 47)}-${String((index % 12) + 1).padStart(2, "0")}-${String((index % 27) + 1).padStart(2, "0")}`,
    gender: (["Female", "Male", "Other", "Prefer not to say"] as Gender[])[
      index % 4
    ],
    address: `Demo residence ${index + 1}, Sample Lane, Barangay ${barangayName}, Cebu City`,
  };
}
