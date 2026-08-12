"""Base webhook platform: POST a JSON payload to a webhook URL."""

import logging

import requests


class UrlNoneTypeException(Exception):
    pass


class Platform:
    def __init__(self, url: str = None):
        if not url:
            raise UrlNoneTypeException("Url cannot be None")
        self.url = url

    def create_standard_post(self, data: dict):
        response = requests.post(self.url, json=data, timeout=10)
        if response.status_code == 200:
            logging.info("Post created")
        else:
            logging.error(
                "Failed to create post. Status code: %s", response.status_code
            )
        return response


class Mattermost(Platform):
    pass


class Slack(Platform):
    pass


class Google(Platform):
    pass
