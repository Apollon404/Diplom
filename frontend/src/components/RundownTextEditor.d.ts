import React from "react";
import type { Rundown, Story, StoryPayload, UserRole } from "../types";
export default function RundownTextEditor(props: {
    rundowns: Rundown[];
    stories: Story[];
    onStatusChange: (storyId: number, status: Story["status"]) => void;
    onCreateStory: (payload: StoryPayload) => Promise<any>;
    isCreatingStory: boolean;
    userRole: UserRole;
    token?: string;
    currentUserEmail?: string;
    showModal: (opts: {
        title?: string;
        message?: React.ReactNode;
        confirmText?: string;
        cancelText?: string;
    }) => Promise<boolean>;
}): import("react/jsx-runtime").JSX.Element;
