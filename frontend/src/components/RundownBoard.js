import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function RundownBoard({ rundown, stories }) {
    if (!rundown) {
        return (_jsxs("div", { className: "card", children: [_jsx("h3", { children: "No rundown scheduled" }), _jsx("p", { children: "Create a rundown in the backend or via API to start stacking stories." })] }));
    }
    const rundownItems = rundown.items ?? [];
    const storyMap = new Map(stories.map((story) => [story.id, story]));
    return (_jsxs("div", { className: "card", children: [_jsx("h3", { children: rundown.name }), _jsx("p", { children: rundown.description }), _jsx("ul", { className: "rundown-list", children: rundownItems.map((item) => {
                    const story = storyMap.get(item.story_id);
                    return (_jsxs("li", { children: [_jsxs("span", { children: ["#", item.position] }), _jsxs("div", { children: [_jsx("strong", { children: story?.title ?? "Missing story" }), _jsx("small", { children: story?.status })] }), _jsx("span", { children: item.duration_seconds ? `${item.duration_seconds}s` : "--" })] }, item.id));
                }) })] }));
}
