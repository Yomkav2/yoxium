use crate::models::WaveStation;
use serde_json::Value;
use std::collections::HashSet;

pub fn legacy(value: &Value) -> Vec<WaveStation> {
    value["result"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let station = entry.get("station").unwrap_or(entry);
            let kind = station["id"]["type"].as_str()?;
            let tag = station["id"]["tag"].as_str()?;
            let classification = station["idForFrom"].as_str().unwrap_or(kind).to_lowercase();
            let category = if kind == "genre" || classification.contains("genre") {
                "genre"
            } else if kind == "moodEnergy" || kind == "mood" || classification.contains("mood") {
                "mood"
            } else if kind == "activity" || classification.contains("activity") {
                "activity"
            } else {
                return None;
            };
            Some(WaveStation {
                seed: format!("{kind}:{tag}"),
                title: station["name"].as_str()?.into(),
                category: category.into(),
            })
        })
        .collect()
}

/// The old station list is empty for newer accounts. Genres and dashboard settings
/// provide the current catalogue and the exact serialized seeds used by the client.
pub fn modern(genres: &Value, dashboard: &Value, language: &str) -> Vec<WaveStation> {
    fn append_genres(
        entries: &[Value],
        language: &str,
        out: &mut Vec<WaveStation>,
        seen: &mut HashSet<String>,
    ) {
        for genre in entries {
            if let Some(id) = genre["id"].as_str().filter(|id| *id != "all") {
                if seen.insert(id.to_owned()) {
                    if let Some(title) = genre["titles"][language]["title"]
                        .as_str()
                        .or_else(|| genre["title"].as_str())
                    {
                        out.push(WaveStation {
                            seed: format!("genre:{id}"),
                            title: title.into(),
                            category: "genre".into(),
                        });
                    }
                }
            }
            if let Some(children) = genre["subGenres"].as_array() {
                append_genres(children, language, out, seen);
            }
        }
    }
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    if let Some(entries) = genres["result"].as_array() {
        append_genres(entries, language, &mut out, &mut seen);
    }
    for entry in dashboard["result"]["stations"]
        .as_array()
        .into_iter()
        .flatten()
    {
        for kind in ["moodEnergy", "activity"] {
            for option in entry["station"]["restrictions2"][kind]["possibleValues"]
                .as_array()
                .into_iter()
                .flatten()
            {
                if let (Some(seed), Some(title)) =
                    (option["serializedSeed"].as_str(), option["name"].as_str())
                {
                    if seen.insert(seed.to_owned()) {
                        out.push(WaveStation {
                            seed: seed.into(),
                            title: title.into(),
                            category: if kind == "activity" {
                                "activity"
                            } else {
                                "mood"
                            }
                            .into(),
                        });
                    }
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn new_catalog_uses_localized_nested_genres_and_exact_mood_seeds() {
        let genres = json!({"result":[{"id":"rock","title":"Рок","titles":{"en":{"title":"Rock"}},"subGenres":[{"id":"indie","title":"Indie"}]}]});
        let dashboard = json!({"result":{"stations":[{"station":{"restrictions2":{"moodEnergy":{"possibleValues":[{"name":"Calm","serializedSeed":"settingMoodEnergy:calm"}]}}}}]}});
        let list = modern(&genres, &dashboard, "en");
        assert_eq!(list.len(), 3);
        assert_eq!(list[0].title, "Rock");
        assert_eq!(list[1].seed, "genre:indie");
        assert_eq!(list[2].seed, "settingMoodEnergy:calm");
        assert!(legacy(&json!({"result":[]})).is_empty());
    }
}
