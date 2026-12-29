from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.contrib.auth.models import User
from .models import Message

online_users = {}  # {user_id: تعداد اتصال‌های باز}

class ChatConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.user = self.scope['user']
        if not self.user.is_authenticated:
            await self.close()
            return

        self.group_name = f'user_{self.user.id}'
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.channel_layer.group_add('presence', self.channel_name)  # گروه همه
        await self.accept()

        online_users[self.user.id] = online_users.get(self.user.id, 0) + 1
        if online_users[self.user.id] == 1:  # اولین اتصال: تازه آنلاین شده
            await self.notify_presence(True)

    async def disconnect(self, close_code):
        if not self.user.is_authenticated:
            return

        await self.channel_layer.group_discard(self.group_name, self.channel_name)
        await self.channel_layer.group_discard('presence', self.channel_name)

        online_users[self.user.id] -= 1
        if online_users[self.user.id] == 0:  # آخرین اتصال هم بسته شد
            del online_users[self.user.id]
            await self.notify_presence(False)

    async def notify_presence(self, online):
        await self.channel_layer.group_send('presence', {
            'type': 'chat.message',
            'message': {'presence': self.user.username, 'online': online},
        }) 

    async def receive_json(self, content):
        """دریافت پیام از مرورگر """
        result = await self.save_message(content)
        if result is None:
            return

        receiver_id, message = result
        # ارسال برای گیرنده و خود فرستنده
        for user_id in (receiver_id, self.user.id):
            await self.channel_layer.group_send(
                f'user_{user_id}',
                {'type': 'chat.message', 'message': message},
            )

    async def chat_message(self, event):
        """پیامی که به گروه رسیده را به مرورگر می‌فرستد"""
        await self.send_json(event['message'])

    async def chat_delete(self, event):
        await self.send_json({'deleted': event['id']})

    @database_sync_to_async
    def save_message(self, content):
        receiver = User.objects.filter(username=content.get('to')).first()
        if not receiver or receiver == self.user:
            return None

        data = {'sender': self.user, 'receiver': receiver}

        if 'latitude' in content:
            try:
                lat = float(content['latitude'])
                lng = float(content['longitude'])
            except (KeyError, TypeError, ValueError):
                return None
            if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                return None
            data.update(message_type='location', latitude=lat, longitude=lng)
        else:
            text = str(content.get('text', '')).strip()
            if not text:
                return None
            data['text'] = text

        message = Message.objects.create(**data)
        return receiver.id, message.to_dict()