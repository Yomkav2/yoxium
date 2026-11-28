package dev.yoxium.app

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONObject

@androidx.annotation.OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {
  companion object { var instance: PlaybackService? = null; const val LIKE = "yoxium.like" }
  private lateinit var player: ExoPlayer
  private var session: MediaSession? = null
  private val handler = Handler(Looper.getMainLooper())
  private var liked = false
  private var metadata = MediaMetadata.EMPTY
  private var mediaId = ""
  private var lastEnded = false
  private val pulse = object : Runnable {
    override fun run() { publish(); handler.postDelayed(this, 1000) }
  }
  override fun onCreate() {
    super.onCreate(); instance = this
    player = ExoPlayer.Builder(this).build().apply {
      setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
      setHandleAudioBecomingNoisy(true)
      setWakeMode(C.WAKE_MODE_LOCAL)
      addListener(object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
          val ended = player.playbackState == Player.STATE_ENDED
          publish(if (ended && !lastEnded) "ended" else "state")
          lastEnded = ended
        }
        override fun onPlayerError(error: PlaybackException) { publish("error", error.errorCodeName) }
      })
    }
    val controls = object : ForwardingPlayer(player) {
      override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
        .add(Player.COMMAND_SEEK_TO_NEXT).add(Player.COMMAND_SEEK_TO_PREVIOUS)
        .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM).add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM).build()
      override fun isCommandAvailable(command: Int) = availableCommands.contains(command)
      override fun seekToNext() { MainActivity.mediaAction("next") }
      override fun seekToNextMediaItem() { MainActivity.mediaAction("next") }
      override fun seekToPrevious() { MainActivity.mediaAction("prev") }
      override fun seekToPreviousMediaItem() { MainActivity.mediaAction("prev") }
    }
    session = MediaSession.Builder(this, controls)
      .setSessionActivity(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
      .setCallback(object : MediaSession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
          if (!controller.isTrusted && controller.packageName != packageName) return MediaSession.ConnectionResult.reject()
          val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(SessionCommand(LIKE, Bundle.EMPTY)).build()
          return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailableSessionCommands(commands).build()
        }
        override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo, command: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
          if (command.customAction == LIKE) MainActivity.mediaAction("like")
          return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
      }).build()
    addSession(session!!)
    updateButtons(); handler.post(pulse); MainActivity.playbackReady(this)
  }
  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session
  fun command(data: JSONObject) {
    when(data.getString("action")) {
      "load" -> {
        lastEnded = false
        player.volume = data.optDouble("volume", 1.0).toFloat().coerceIn(0f,1f)
        player.setMediaItem(MediaItem.Builder().setUri(data.getString("url")).setMediaId(mediaId).setMediaMetadata(metadata).build())
        player.prepare(); player.play()
      }
      "play" -> player.play()
      "pause" -> player.pause()
      "stop" -> { player.stop(); player.clearMediaItems() }
      "seek" -> player.seekTo(data.optLong("positionMs").coerceAtLeast(0))
      "repeat" -> player.repeatMode = if (data.optBoolean("enabled")) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
      "volume" -> player.volume = data.optDouble("value", 1.0).toFloat().coerceIn(0f,1f)
      "metadata" -> {
        liked = data.optBoolean("liked"); mediaId = data.optString("id")
        metadata = MediaMetadata.Builder().setTitle(data.optString("title")).setArtist(data.optString("artist")).setAlbumTitle("Yoxium")
          .setArtworkUri(data.optString("cover").takeIf {it.isNotEmpty()}?.let {Uri.parse(it)}).build()
        player.currentMediaItem?.let { player.replaceMediaItem(player.currentMediaItemIndex, it.buildUpon().setMediaId(mediaId).setMediaMetadata(metadata).build()) }
        updateButtons()
      }
    }
    publish()
  }
  private fun updateButtons() {
    session?.setMediaButtonPreferences(listOf(CommandButton.Builder(if(liked) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
      .setDisplayName(if(liked) "Unlike" else "Like").setSessionCommand(SessionCommand(LIKE, Bundle.EMPTY)).build()))
  }
  private fun publish(event: String = "state", error: String? = null) {
    if (!::player.isInitialized) return
    val result = JSONObject().put("url",player.currentMediaItem?.localConfiguration?.uri?.toString() ?: "")
      .put("positionMs",player.currentPosition.coerceAtLeast(0)).put("durationMs",if(player.duration == C.TIME_UNSET) 0 else player.duration)
      .put("playing",player.isPlaying).put("paused",!player.playWhenReady || player.playbackState == Player.STATE_ENDED).put("ready",player.playbackState == Player.STATE_READY)
      .put("ended",player.playbackState == Player.STATE_ENDED).put("event",event)
    if(error != null) result.put("error",error)
    MainActivity.audioState(result)
  }
  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null); session?.release(); player.release(); instance = null; super.onDestroy()
  }
}
