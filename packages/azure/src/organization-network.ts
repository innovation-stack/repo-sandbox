import type { OrganizationNames } from "./resource-names";

// An organization's own virtual network: one network and one delegated subnet in its resource group, made the same way
// every time, shared with no other organization and joined to none. The address ranges are the product's own constants:
// no two organizations' networks are ever joined, so every organization may use the same ones and none is taken from a
// customer.

/**
 * What an organization's network is, as Azure names it. The provider makes it with a subnet inside its one request, so a
 * network is never left without its subnet.
 */
export const organizationNetwork = {
    /** The kind of Azure resource it is, as Azure's own list of where each kind is offered names it. */
    resourceType: "Microsoft.Network/virtualNetworks",
    apiVersion: "2024-05-01",
    /** The whole network's range; the subnet takes the start of it. */
    addressSpace: "10.0.0.0/16",
    /** The resource provider that must be registered in the subscription before a network is made. */
    provider: "Microsoft.Network",
    /** The service the subnet is delegated to, so the sandbox service may place its sandboxes' network cards in it. */
    delegation: { name: "sandboxes", serviceName: "Microsoft.App/environments" },
    /** The service endpoint that lets the organization's file store admit this subnet, which the secret store never lists. */
    serviceEndpoint: "Microsoft.Storage",
} as const;

/** The prefix lengths a subnet may be given: wide enough for the sandboxes, within the network's own range. */
export const subnetPrefixLengths = { shortest: 16, longest: 28, default: 24 } as const;

/**
 * The subnet's range: the start of the network's range, as long as the prefix says.
 * @param prefixLength how many leading bits the range fixes
 * @returns the range in CIDR form
 */
export const subnetPrefixOf = (prefixLength: number) => `10.0.0.0/${String(prefixLength)}`;

/**
 * What the organization's network and subnet are made with: the network's range, and the one subnet with its delegation
 * to the sandbox service and the storage service endpoint, so a read back from Azure shows the same.
 * @param names the organization's names
 * @param prefixLength the subnet's prefix length, within `subnetPrefixLengths`
 * @returns the properties to send
 */
export const organizationNetworkProperties = (names: Pick<OrganizationNames, "subnet">, prefixLength: number) => ({
    addressSpace: { addressPrefixes: [organizationNetwork.addressSpace] },
    subnets: [
        {
            name: names.subnet,
            properties: {
                addressPrefix: subnetPrefixOf(prefixLength),
                delegations: [
                    {
                        name: organizationNetwork.delegation.name,
                        properties: { serviceName: organizationNetwork.delegation.serviceName },
                    },
                ],
                serviceEndpoints: [{ service: organizationNetwork.serviceEndpoint }],
            },
        },
    ],
});

type Places = Pick<OrganizationNames, "virtualNetwork" | "subnet">;

/**
 * Where an organization's network is, as its resource id.
 * @param subscriptionId the subscription the provisioner works in
 * @param resourceGroup the organization's resource group
 * @param names the organization's names
 * @returns the network's resource id
 */
export const organizationNetworkIdOf = (subscriptionId: string, resourceGroup: string, names: Places) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${resourceGroup}/providers/${organizationNetwork.resourceType}/${names.virtualNetwork}`;

/**
 * Where an organization's subnet is, as its resource id: the one a sandbox group is bound to and the address the saved
 * network is reached at.
 * @param subscriptionId the subscription the provisioner works in
 * @param resourceGroup the organization's resource group
 * @param names the organization's names
 * @returns the subnet's resource id
 */
export const organizationSubnetIdOf = (subscriptionId: string, resourceGroup: string, names: Places) =>
    `${organizationNetworkIdOf(subscriptionId, resourceGroup, names)}/subnets/${names.subnet}`;

/** What a sandbox group's link to its subnet is, as the sandbox service names it. */
export const sandboxNetworkConnection = {
    /** The segment under a sandbox group where its connections are. */
    segment: "vnetConnections",
    /** What the connection holds: the subnet the group's sandboxes are placed in. */
    propertiesOf: (subnetId: string) => ({ subnetId }),
} as const;

/**
 * Where a sandbox group's connection to its organization's subnet is, as its resource id.
 * @param groupId the sandbox group's resource id
 * @param names the organization's names
 * @returns the connection's resource id
 */
export const networkConnectionIdOf = (groupId: string, names: Pick<OrganizationNames, "networkConnection">) =>
    `${groupId}/${sandboxNetworkConnection.segment}/${names.networkConnection}`;

/**
 * The actions of Azure the provisioner needs to make, read, join and remove an organization's network and its sandbox
 * group's connection; the installer's role is made of them, and the provisioner checks at its start that the installed
 * role holds each, so a missing one is named before any organization is touched.
 */
export const networkActions = [
    "Microsoft.Network/virtualNetworks/read",
    "Microsoft.Network/virtualNetworks/write",
    "Microsoft.Network/virtualNetworks/delete",
    "Microsoft.Network/virtualNetworks/subnets/read",
    "Microsoft.Network/virtualNetworks/subnets/write",
    "Microsoft.Network/virtualNetworks/subnets/delete",
    "Microsoft.Network/virtualNetworks/subnets/join/action",
    "Microsoft.App/sandboxGroups/vnetConnections/read",
    "Microsoft.App/sandboxGroups/vnetConnections/write",
    "Microsoft.App/sandboxGroups/vnetConnections/delete",
] as const;
