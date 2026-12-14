import json
import tempfile
import unittest
from pathlib import Path

from scripts.append_farewell_message import append_message


class AppendFarewellMessageTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.messages_file = Path(self.temp_dir.name) / "messages.json"
        self.entry = {
            "id": "d85b1407-351d-4694-9392-03acc5870eb1",
            "name": "A teammate",
            "message": "All the best, Leo!",
            "submittedAt": "2026-12-18T09:30:00.000Z",
        }

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_appends_valid_message_to_empty_file(self):
        self.assertTrue(append_message(self.messages_file, self.entry))
        self.assertEqual(json.loads(self.messages_file.read_text(encoding="utf-8")), [self.entry])

    def test_duplicate_message_id_is_not_appended_twice(self):
        self.assertTrue(append_message(self.messages_file, self.entry))
        self.assertFalse(append_message(self.messages_file, self.entry))
        self.assertEqual(len(json.loads(self.messages_file.read_text(encoding="utf-8"))), 1)

    def test_rejects_oversized_message_without_writing(self):
        with self.assertRaisesRegex(ValueError, "message must be"):
            append_message(self.messages_file, {**self.entry, "message": "x" * 501})
        self.assertFalse(self.messages_file.exists())

    def test_rejects_invalid_timestamp_without_writing(self):
        with self.assertRaisesRegex(ValueError, "submittedAt"):
            append_message(self.messages_file, {**self.entry, "submittedAt": "not-a-date"})
        self.assertFalse(self.messages_file.exists())


if __name__ == "__main__":
    unittest.main()
