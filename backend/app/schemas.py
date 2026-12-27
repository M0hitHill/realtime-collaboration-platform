from typing import Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    type: Literal["chat"] = "chat"
    text: str = Field(min_length=1, max_length=2000)


class DocumentEdit(BaseModel):
    type: Literal["edit"] = "edit"
    document: str = Field(max_length=50000)


class TypingEvent(BaseModel):
    type: Literal["typing"] = "typing"
    active: bool
