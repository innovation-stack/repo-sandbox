import { Schema } from "effect";
import { OrganizationId } from "../organization/model";

/**
 * @definition Release: one built version of the run image, with its digest and version; not a deployment of the
 * applications.
 *
 * Its version is the day it was built and its commit's short id, such as `2026.11.12-1f38dc6`, and its digest is what
 * the image is pulled by, so a release never changes once published. It holds nothing else: no key, no token and no
 * customer data.
 */
export class Release extends Schema.Class<Release>("repo-sandbox/domain/release/model/Release")(
    Schema.Struct({
        version: Schema.String.check(Schema.isPattern(/^\d{4}\.\d{2}\.\d{2}-[0-9a-f]{7}$/)),
        digest: Schema.String.check(Schema.isPattern(/^sha256:[0-9a-f]{64}$/)),
        builtAt: Schema.Date,
    }),
) {}

/**
 * @definition Disk image: the bootable form of one release in one sandbox group, with its own id, which a sandbox is
 * created from; not the release and not the image in a registry.
 *
 * An organization holds at most one for each release, recorded with the organization and the release's version. Its id
 * is the sandbox service's, in letters, digits and dashes, and it holds no key, no token and no customer data.
 */
export class DiskImage extends Schema.Class<DiskImage>("repo-sandbox/domain/release/model/DiskImage")(
    Schema.Struct({
        organizationId: OrganizationId,
        releaseVersion: Release.fields.version,
        id: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9-]{1,63}$/)),
        createdAt: Schema.Date,
    }),
) {}
