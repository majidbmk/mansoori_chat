from django.contrib.auth import login
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.mixins import LoginRequiredMixin
from django.urls import reverse_lazy
from django.views.generic import CreateView, TemplateView
from django.contrib import messages
from django.contrib.auth.models import User
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views import View
from .models import Message
from pathlib import Path
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from .forms import Myform
from .consumers import online_users


class RegisterView(CreateView):

    form_class = Myform
    template_name = 'register.html'
    success_url = reverse_lazy('chat')

    def form_valid(self, form):
        response = super().form_valid(form)  # ذخیره کاربر
        login(self.request, self.object)     # ورود خودکار
        return response


class ChatView(LoginRequiredMixin, TemplateView):
    template_name = 'chat.html'


class UserSearchView(LoginRequiredMixin, View):
    def get(self, request):
        me = request.user
        query = request.GET.get('q', '').strip()

        if query:
            users = User.objects.filter(username__icontains=query)
        else:
            users = User.objects.filter(
                Q(sender_messages__receiver=me) if False else
                Q(sent_messages__receiver=me) | Q(received_messages__sender=me)
            ).distinct()

        result = [
            {'username': user.username, 'online': user.id in online_users}
            for user in users.exclude(id=me.id)[:20]
        ]
        return JsonResponse({'users': result})


class MessageListView(LoginRequiredMixin, View):
    def get(self, request, username):
        me = request.user
        other = get_object_or_404(User, username=username)
        messages = Message.objects.filter(
            Q(sender=me, receiver=other) | Q(sender=other, receiver=me)
        ).select_related('sender', 'receiver')
        return JsonResponse({
            'messages': [m.to_dict() for m in messages],
            'online': other.id in online_users,
        })



IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.gif', '.webp']
ALLOWED_TYPES = IMAGE_TYPES + ['.pdf', '.txt', '.zip', '.docx', '.xlsx', '.pptx', '.mp3', '.mp4' , '.py' , '.html' , '.css' , '.apk']


class UploadView(LoginRequiredMixin, View):
    def post(self, request, username):
        receiver = get_object_or_404(User, username=username)
        file = request.FILES.get('file')

        if not file or receiver == request.user:
            return JsonResponse({'error': 'درخواست نامعتبر است'}, status=400)
        if file.size > 7 * 1024 * 1024:
            return JsonResponse({'error': 'حجم فایل بیشتر از 7 مگابایت است'}, status=400)

        extension = Path(file.name).suffix.lower()
        if extension not in ALLOWED_TYPES:
            return JsonResponse({'error': 'این نوع فایل مجاز نیست'}, status=400)

        message = Message.objects.create(
            sender=request.user,
            receiver=receiver,
            message_type='image' if extension in IMAGE_TYPES else 'file',
            file=file,
        )

        # خبر دادن به دو طرف از طریق وب‌سوکت
        channel_layer = get_channel_layer()
        for user in (receiver, request.user):
            async_to_sync(channel_layer.group_send)(
                f'user_{user.id}',
                {'type': 'chat.message', 'message': message.to_dict()},
            )
        return JsonResponse({'ok': True})


class DeleteMessageView(LoginRequiredMixin, View):
    def post(self, request, message_id):
        # فقط فرستنده می‌تواند پیام خودش را حذف کند
        message = get_object_or_404(Message, id=message_id, sender=request.user)
        receiver_id = message.receiver_id

        if message.file:
            message.file.delete(save=False)  # حذف فایل از پوشه media
        message.delete()

        channel_layer = get_channel_layer()
        for user_id in (receiver_id, request.user.id):
            async_to_sync(channel_layer.group_send)(
                f'user_{user_id}',
                {'type': 'chat.delete', 'id': message_id},
            )
        return JsonResponse({'ok': True})


class EditMessageView(LoginRequiredMixin, View):
    def post(self, request, message_id):
        message = get_object_or_404(
            Message, id=message_id, sender=request.user, message_type='text'
        )
        text = request.POST.get('text', '').strip()
        if not text:
            return JsonResponse({'error': 'متن خالی است'}, status=400)

        message.text = text
        message.save(update_fields=['text'])

        data = message.to_dict()
        data['edited'] = True

        channel_layer = get_channel_layer()
        for user_id in (message.receiver_id, request.user.id):
            async_to_sync(channel_layer.group_send)(
                f'user_{user_id}',
                {'type': 'chat.message', 'message': data},
            )
        return JsonResponse({'ok': True})




class UserInfoView(LoginRequiredMixin, View):
    def get(self, request, username):
        user = get_object_or_404(User, username=username)
        return JsonResponse({
            'username': user.username,
            'full_name': user.get_full_name(),
            'date_joined': user.date_joined,
            'last_login': user.last_login,
        })


class ClearMessagesView(LoginRequiredMixin, View):
    def post(self, request, username):
        me = request.user
        other = get_object_or_404(User, username=username)
        messages = Message.objects.filter(
            Q(sender=me, receiver=other) | Q(sender=other, receiver=me)
        )

        for message in messages:
            if message.file:
                message.file.delete(save=False)
        messages.delete()

        channel_layer = get_channel_layer()
        for user in (me, other):
            async_to_sync(channel_layer.group_send)(
                f'user_{user.id}',
                {'type': 'chat.message',
                 'message': {'cleared': [me.username, other.username]}},
            )
        return JsonResponse({'ok': True})