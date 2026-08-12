from typing import List, Literal, Optional

from pydantic import BaseModel, field_validator


class Hook(BaseModel):
    url: str
    display_name: Optional[str] = None
    platform: Literal["slack", "mattermost", "teams", "google"]


class HookRequest(BaseModel):
    organization_id: str
    hook: Hook


class HooksRequest(BaseModel):
    hooks: List[HookRequest]


class DeleteHooksRequest(BaseModel):
    topicFilter: Optional[str] = None
    hooks: List[str]


class SubscribeRequest(BaseModel):
    topicFilter: str
    hooks: List[str]


class UnsubscribeRequest(BaseModel):
    topicFilter: str
    hooks: List[str]


class MessageRequest(BaseModel):
    topic: str
    message: str
    rich_content: Optional[dict] = None

    @field_validator("topic", mode="before")
    def validate_topic(cls, value):
        if "#" in value or "*" in value:
            raise ValueError("Topic must not contain '#' or '*'")
        return value


class SimpleMessageRequest(BaseModel):
    hook: str


class GenerateSubscriptionTokenRequest(BaseModel):
    topicFilter: str
    label: Optional[str] = None


class RevokeSubscriptionTokenRequest(BaseModel):
    topicFilter: str
    tokenId: str
