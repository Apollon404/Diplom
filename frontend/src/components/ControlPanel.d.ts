import React from "react";
import type { MediaAsset, Story } from "../types";
type Props = {
    rundownId?: number;
    token?: string | null;
    stories?: Story[];
    media?: MediaAsset[];
};
export declare const ControlPanel: React.FC<Props>;
export default ControlPanel;
