import type { Rundown, Story } from "../types";

interface Props {
  rundown?: Rundown;
  stories: Story[];
}

export function RundownBoard({ rundown, stories }: Props) {
  if (!rundown) {
    return (
      <div className="card">
        <h3>No rundown scheduled</h3>
        <p>Create a rundown in the backend or via API to start stacking stories.</p>
      </div>
    );
  }

  const rundownItems = rundown.items ?? [];
  const storyMap = new Map(stories.map((story) => [story.id, story]));

  return (
    <div className="card">
      <h3>{rundown.name}</h3>
      <p>{rundown.description}</p>
      <ul className="rundown-list">
        {rundownItems.map((item) => {
          const story = storyMap.get(item.story_id);
          return (
            <li key={item.id}>
              <span>#{item.position}</span>
              <div>
                <strong>{story?.title ?? "Missing story"}</strong>
                <small>{story?.status}</small>
              </div>
              <span>{item.duration_seconds ? `${item.duration_seconds}s` : "--"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

