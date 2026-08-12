"""MQTT-style topic matching (`+` single level, `#` multi level)."""


def match_mqtt_topic(topic_filter: str, topic: str) -> bool:
    if topic_filter is None or topic is None:
        return False

    filter_parts = topic_filter.split("/")
    topic_parts = topic.split("/")

    for f, t in zip(filter_parts, topic_parts):
        if f == "#":
            return True
        if f != "+" and f != t:
            return False

    return len(filter_parts) == len(topic_parts) or (
        filter_parts[-1] == "#" and len(filter_parts) <= len(topic_parts)
    )
