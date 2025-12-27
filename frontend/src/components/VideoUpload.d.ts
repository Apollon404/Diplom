interface Props {
    storyId?: number;
    showModal?: (opts: {
        title?: string;
        message?: any;
        confirmText?: string;
        cancelText?: string;
    }) => Promise<boolean>;
}
export declare function VideoUpload({ storyId, showModal }: Props): import("react/jsx-runtime").JSX.Element;
export {};
