from django.contrib.auth.models import User
from django.db import models


class Message(models.Model):
    TYPES = [
        ('text', 'متن'),
        ('image', 'عکس'),
        ('file', 'فایل'),
        ('location', 'موقعیت مکانی'),
    ]

    sender = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_messages')
    receiver = models.ForeignKey(User, on_delete=models.CASCADE, related_name='received_messages')
    message_type = models.CharField(max_length=10, choices=TYPES, default='text')

    text = models.TextField(blank=True)
    file = models.FileField(upload_to='uploads/', blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f'{self.sender} -> {self.receiver} ({self.message_type})'

    def to_dict(self):
        """تبدیل پیام به دیکشنری برای ارسال به مرورگر به شکل JSON"""
        return {
            'id': self.id,
            'sender': self.sender.username,
            'receiver': self.receiver.username,
            'type': self.message_type,
            'text': self.text,
            'file_url': self.file.url if self.file else None,
            'latitude': self.latitude,
            'longitude': self.longitude,
            'created_at': self.created_at.isoformat(),
        }