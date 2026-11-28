import { Badge } from "@repo-sandbox/ui/components/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@repo-sandbox/ui/components/sheet";
import type { AppRuntime } from "@/lib/api-client";
import { m } from "@/lib/paraglide/messages.js";
import type { RepositoryAnswer } from "../answers-by-name";
import { RepositoryTree } from "./tree";

/**
 * The files of one repository in a panel on the right, as tall as the window: its heading names the repository and says
 * which branch the files are of, and the tree, its loading, its no data state or its error fill the rest. The panel is a
 * dialog, so the keyboard stays in it until it is closed, and closing it returns to the repository that opened it. Each
 * file and folder can be excluded from the analysis and included again from the tree.
 * @param props the app's runtime, the project's names, the repository open and what closing does
 * @returns the panel, shown while a repository is open
 * @user-journey exclude-files-and-folders-from-analysis
 */
export function RepositoryPanel({
    runtime,
    organization,
    project,
    repository,
    onClose,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string;
    readonly project: string;
    readonly repository: RepositoryAnswer | undefined;
    readonly onClose: () => void;
}) {
    return (
        <Sheet
            open={repository !== undefined}
            onOpenChange={(open) => {
                if (!open) {
                    onClose();
                }
            }}
        >
            <SheetContent className="data-[side=right]:sm:max-w-md">
                {repository === undefined ? null : (
                    <>
                        <SheetHeader>
                            <SheetTitle>{m.repository_files_title({ repository: repository.fullName })}</SheetTitle>
                            <SheetDescription>
                                {m.repository_files_tracked_on()}{" "}
                                <Badge variant="secondary">
                                    <span className="sr-only">{m.repositories_branch_label()}: </span>
                                    {repository.defaultBranch}
                                </Badge>
                            </SheetDescription>
                            <p className="text-sm text-muted-foreground">{m.exclusions_hint()}</p>
                        </SheetHeader>
                        <div className="min-h-0 flex-1 px-spacing-lg pb-spacing-lg">
                            <RepositoryTree
                                key={repository.fullName}
                                runtime={runtime}
                                organization={organization}
                                project={project}
                                repository={repository.fullName}
                            />
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
