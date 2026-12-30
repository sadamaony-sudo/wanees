package com.sadamaony.wanees

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class AlarmLogicTest {

    private fun item(id: String, at: Long) = AlarmScheduler.Item(id, "t", at)

    /* ---------- الشكل الحقيقي من السيرفر المنشور ---------- */

    @Test
    fun realServerShapeIsReadAsMillis() {
        val o = JSONObject("""{"id":"ap_10df379423242d22","title":"اختبار","when_ms":1798646397856}""")
        assertEquals(1798646397856L, AlarmScheduler.atOf(o))
    }

    @Test
    fun thirteenDigitsAreNotMultiplied() {
        assertEquals(1798646397856L, AlarmScheduler.normMs(1798646397856L))
    }

    @Test
    fun tenDigitSecondsAreConverted() {
        assertEquals(1798646397000L, AlarmScheduler.normMs(1798646397L))
    }

    @Test
    fun nonsenseIsRejectedNotSilentlyShifted() {
        assertEquals(0L, AlarmScheduler.normMs(12345L))
        assertEquals(0L, AlarmScheduler.normMs(0L))
        assertEquals(0L, AlarmScheduler.normMs(-5L))
    }

    /* ---------- صيغ تانية محتملة ---------- */

    @Test
    fun isoWithZoneIsRead() {
        val o = JSONObject("""{"at":"2026-12-30T16:00:00Z"}""")
        assertEquals(Instant.parse("2026-12-30T16:00:00Z").toEpochMilli(), AlarmScheduler.atOf(o))
    }

    @Test
    fun naiveLocalIsReadAsCairoTime() {
        val o = JSONObject("""{"at":"2026-12-30T18:30:00"}""")
        val expected = LocalDateTime.parse("2026-12-30T18:30:00")
            .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        assertEquals(expected, AlarmScheduler.atOf(o))
    }

    @Test
    fun missingTimeIsZero() {
        assertEquals(0L, AlarmScheduler.atOf(JSONObject("""{"id":"x","title":"t"}""")))
    }

    /* ---------- منطق الإلغاء ---------- */

    @Test
    fun emptyResponseKeepsExistingAlarms() {
        val now = System.currentTimeMillis()
        val prev = mapOf("srv:a" to now + 60_000L)
        val plan = AlarmScheduler.planSet(prev, "srv:", emptyList())
        assertTrue(plan.toCancel.isEmpty())
        assertTrue(plan.merged.containsKey("srv:a"))
        assertTrue(plan.toSet.isEmpty())
    }

    @Test
    fun missingItemIsCancelledOnlyWhenListHasItems() {
        val now = System.currentTimeMillis()
        val prev = mapOf("srv:a" to now + 60_000L, "srv:b" to now + 120_000L)
        val plan = AlarmScheduler.planSet(prev, "srv:", listOf(item("a", now + 60_000L)))
        assertEquals(listOf("srv:b"), plan.toCancel)
        assertTrue(plan.toSet.isEmpty())
    }

    @Test
    fun newItemIsScheduled() {
        val now = System.currentTimeMillis()
        val plan = AlarmScheduler.planSet(emptyMap(), "srv:", listOf(item("x", now + 60_000L)))
        assertEquals(1, plan.toSet.size)
        assertEquals("srv:x", "srv:" + plan.toSet[0].id)
    }

    @Test
    fun otherSourceIsNeverTouched() {
        val now = System.currentTimeMillis()
        val prev = mapOf("loc:1" to now + 60_000L)
        val plan = AlarmScheduler.planSet(prev, "srv:", listOf(item("a", now + 60_000L)))
        assertTrue(plan.merged.containsKey("loc:1"))
        assertTrue(plan.toCancel.isEmpty())
    }
}
