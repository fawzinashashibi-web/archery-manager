
import type {
  Person,
  ArcherProfile,
  Membership,
  License,
} from "@/lib/models";

import {
  archers,
  clubs,
} from "@/lib/data/fixtures";

import {
  federations,
  organizations,
} from "@/lib/data/references";

export type LegacyArcherConversion = {
  person: Person;
  profile: ArcherProfile;
  memberships: Membership[];
  licenses: License[];
};

export function convertLegacyArchers(): LegacyArcherConversion[] {
  return archers.map((archer) => {
    const now = "2026-12-17";

    const person: Person = {
      id: `person_${archer.id}`,
      firstName: archer.firstName,
      lastName: archer.lastName,
      createdAt: now,
    };

    const profile: ArcherProfile = {
      id: archer.id,
      personId: person.id,
      status: "active",
      createdAt: now,
    };

    const legacyClub = clubs.find(
      (club) => club.id === archer.clubId
    );

    const organization = organizations.find(
      (item) =>
        item.name === legacyClub?.name ||
        item.shortName === legacyClub?.shortName
    );

    const membership: Membership | null = organization
      ? {
          id: `membership_${archer.id}`,
          archerProfileId: profile.id,
          organizationId: organization.id,
          status: "active",
          createdAt: now,
        }
      : null;

    const federation = federations.find(
      (item) => item.abbreviation === archer.federation
    );

    const license: License | null =
      membership && federation
        ? {
            id: `license_${archer.id}`,
            membershipId: membership.id,
            federationId: federation.id,
            number: archer.licenseNumber,
            status: "active",
            createdAt: now,
          }
        : null;

    return {
      person,
      profile,
      memberships: membership ? [membership] : [],
      licenses: license ? [license] : [],
    };
  });
}

export function getLegacyConversionSummary() {
  const converted = convertLegacyArchers();

  return {
    archerCount: converted.length,
    personCount: converted.filter((item) => item.person).length,
    profileCount: converted.filter((item) => item.profile).length,
    membershipCount: converted.reduce(
      (total, item) => total + item.memberships.length,
      0
    ),
    licenseCount: converted.reduce(
      (total, item) => total + item.licenses.length,
      0
    ),
    missingMemberships: converted
      .filter((item) => item.memberships.length === 0)
      .map((item) => item.person.firstName + " " + item.person.lastName),
    missingLicenses: converted
      .filter((item) => item.licenses.length === 0)
      .map((item) => item.person.firstName + " " + item.person.lastName),
  };
}

