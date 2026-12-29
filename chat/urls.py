from django.contrib.auth import views as auth_views
from django.urls import path

from . import views

urlpatterns = [
    path('', views.ChatView.as_view(), name='chat'),
    path('register/', views.RegisterView.as_view(), name='register'),
    path('login/', auth_views.LoginView.as_view(template_name='login.html'), name='login'),
    path('logout/', auth_views.LogoutView.as_view(), name='logout'),

    path('users/', views.UserSearchView.as_view(), name='user_search'),
    path('messages/<str:username>/', views.MessageListView.as_view(), name='messages'),

    path('upload/<str:username>/', views.UploadView.as_view(), name='upload'),
    path('delete/<int:message_id>/', views.DeleteMessageView.as_view(), name='delete_message'),
    path('edit/<int:message_id>/', views.EditMessageView.as_view(), name='edit_message'),
    
    path('info/<str:username>/', views.UserInfoView.as_view(), name='user_info'),
    path('clear/<str:username>/', views.ClearMessagesView.as_view(), name='clear_messages'),
]
